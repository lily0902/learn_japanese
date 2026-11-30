"""
替課程單字查重音：UniDic（fugashi）和 Wiktionary 兩個來源都查，再加上〜ます形的固定規則。

用法（在專案根目錄）：
  pip install fugashi unidic-lite
  npx tsx scripts/accent/export-words.ts
  python scripts/accent/lookup.py

輸出：
  scripts/accent/accent-report.csv  全部單字的查詢結果，給人工確認（Excel 可直接開）
  src/data/accents.ts               「採用」欄有值的重音（一致、規則、採用 Wiktionary、規則推論、兩個 Wiktionary 一致、人工確認），網站用
輸入：
  scripts/accent/checked.csv        查過辭典的重音，自己填（「採用」欄是腳本產生的，填在 accent-report.csv 會被蓋掉）
Wiktionary 的回應快取在 scripts/accent/.cache.json，重跑不會重新下載。

重音的寫法：數字是重音核的位置，0 = 平板（沒有下降），n = 第 n 拍之後下降。
拍數：ゃゅょぁぃぅぇぉ 這些小字不算一拍；っ、ん、ー 各算一拍。

狀態：
  一致            UniDic 和 Wiktionary 一樣；兩邊列的重音只有部分相同時，採用共同的那個
  規則            〜ます／〜ません／〜ました，重音核照規則算（見 masu_rule）；名詞＋に 跟名詞一樣
  採用 Wiktionary 複合詞 UniDic 沒有整個詞的重音，Wiktionary 有而且註明了出處（acc_ref）：用它的第一個值
  規則推論        看過報告之後，照構詞規律直接決定的（MANUAL）
  兩個 Wiktionary 一致  其他方法都查不到時，再查 ja.wiktionary，跟 en.wiktionary 一樣才採用。
                  ja 和 en 的編者常常互相參考，不算完全獨立，比「一致」弱
  人工確認        有人查過辭典、填在 checked.csv 的，優先於上面所有判斷
  不一致          兩邊沒有共同的重音，或規則算出來的跟 Wiktionary 不同 → 人工確認
  缺資料          有一邊查不到 → 人工確認
  複合詞，需確認  UniDic 切成好幾個詞，又不是上面能處理的 → 人工確認
  不標            「〜」開頭的詞尾、助詞，和人工決定不標的（NO_MARK）
"""

import csv
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from fugashi import Tagger

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
WORDS = HERE / '.words.json'
PAIR_WORDS = HERE / '.pair-words.json'
CACHE = HERE / '.cache.json'
REPORT = HERE / 'accent-report.csv'
OUT_TS = ROOT / 'src' / 'data' / 'accents.ts'

USER_AGENT = 'learn-japanese-accent-lookup/1.0 (personal Japanese study site; one-off batch at 1 request per second)'
DELAY = 1.0

OK, RULE, WIKI_ONLY, INFERRED, TWO_WIKIS = '一致', '規則', '採用 Wiktionary', '規則推論', '兩個 Wiktionary 一致'
HUMAN = '人工確認'
DIFF, MISSING, COMPOUND, SKIP = '不一致', '缺資料', '複合詞，需確認', '不標'
STATUSES = (OK, RULE, WIKI_ONLY, INFERRED, TWO_WIKIS, HUMAN, DIFF, MISSING, COMPOUND, SKIP)
CHECKED_FILE = HERE / 'checked.csv'
UNRESOLVED = (DIFF, MISSING, COMPOUND)

# ---------- 人工決定（看過 accent-report.csv 之後決定的，重跑也會保留） ----------
# 照構詞規律直接決定的重音（狀態「規則推論」）
MANUAL = {
    'いってきます': 5, 'いってらっしゃい': 6, 'ありがとうございます': 2, '一緒に': 0, '実は': 2,
    '何曜日': 3, 'お兄さん': 2, 'お酒': 0, '一人で': 2, 'かしこまりました': 6,
    'はじめまして': 4, 'こちらこそ': 4, 'どういたしまして': 1, 'おばあさん': 2,
}
# UniDic 的切法套不上規則，但前面其實是一個名詞：查名詞的重音，兩邊一致才套規則
#   名詞＋します → 跟〜します的規則一樣；名詞＋でした → 名詞是平板，核在「で」；名詞＋に → 跟名詞一樣
#   第三個值是套上之後的狀態
NOUN_HEAD = {
    'お願いします': ('お願い', 'おねがい', RULE),
    '自由に': ('自由', 'じゆう', RULE),
    'ごちそうさまでした': ('ごちそうさま', 'ごちそうさま', INFERRED),
}
# 需確認的詞，備註加上的說明
EXTRA_NOTES = {
    '台湾人': '日本人 是 4（核在「じ」），照同樣規律應為 5，但 Wiktionary 是 3，需確認',
}
# 不標重音
NO_MARK = {
    'もう一度お願いします', 'どうぞよろしくお願いします', 'いいですね', '背が高い', '頭がいい',
    '役に立ちます', '連れて行きます', 'ご覧になります', 'ううん',
}

KANA_ONLY = re.compile(r'[ぁ-ゖァ-ヶー]+')
SMALL = 'ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ'

# Wiktionary 把這兩個的讀音寫成實際的發音
READING_ALIASES = {'こんにちは': 'こんにちわ', 'こんばんは': 'こんばんわ'}


def hira(s: str) -> str:
    """片假名轉平假名，ー 保留"""
    return ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)


def clean_reading(s: str) -> str:
    """Wiktionary 的讀音會夾 . ^ - % 空白這些標記，拿掉再比對"""
    return hira(re.sub(r'[.\^\-%\s　]', '', s))


def accents_of(value: str) -> list[int]:
    """「0」「1,0」「2」→ [0]、[1, 0]、[2]"""
    return [int(x) for x in re.findall(r'\d+', value or '')]


def mora_count(reading: str) -> int:
    return sum(1 for c in reading if c not in SMALL)


def joined(values) -> str:
    return ','.join(map(str, values))


# ---------- UniDic ----------
tagger = Tagger()


def feat(node, name: str) -> str:
    value = getattr(node.feature, name, None)
    return '' if value in (None, '*') else value


def kana_of(nodes) -> str:
    return hira(''.join(feat(n, 'kana') or n.surface for n in nodes))


def unidic_nodes(word: str, reading: str):
    """
    在切法的候選裡挑讀音跟我們一樣、最可能的那個（「私」第一個候選是 わたくし，第二個才是 わたし）。
    都不一樣就回傳第一個，第二個值是 False
    """
    paths = tagger.nbestToNodeList(word, 30)
    for nodes in paths:
        if kana_of(nodes) == reading:
            return nodes, True
    return paths[0], False


def shown(nodes) -> str:
    """CSV 的「UniDic 重音」欄：切成好幾個詞時把每段都列出來"""
    if len(nodes) == 1:
        return joined(accents_of(feat(nodes[0], 'aType')))
    return ' + '.join(f'{n.surface}:{feat(n, "aType") or "*"}' for n in nodes)


# ---------- Wiktionary ----------
cache: dict[str, str | None] = json.loads(CACHE.read_text(encoding='utf-8')) if CACHE.exists() else {}
last_request = 0.0
FAILED = object()


def fetch(title: str, wiki: str = 'en'):
    """
    取頁面原始碼（wikitext）。wiki 是 'en' 或 'ja'（ja.wiktionary，快取的 key 前面加 ja:）。
    沒有這個頁面回傳 None；連不上回傳 FAILED（不寫進快取，下次重跑會再查）。
    每次請求至少間隔 1 秒；被限速（429）時照 Retry-After 等，最多試 5 次
    """
    global last_request
    key = title if wiki == 'en' else f'{wiki}:{title}'
    if key in cache:
        return cache[key]
    params = {'action': 'query', 'prop': 'revisions', 'rvprop': 'content', 'rvslots': 'main', 'format': 'json', 'titles': title}
    if wiki != 'en':
        params['redirects'] = '1'  # ja.wiktionary 的假名頁常常是轉址（ごちそうさま → 御馳走様）
    url = f'https://{wiki}.wiktionary.org/w/api.php?{urllib.parse.urlencode(params)}'
    for attempt in range(5):
        wait = DELAY - (time.monotonic() - last_request)
        if wait > 0:
            time.sleep(wait)
        last_request = time.monotonic()
        try:
            req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.load(r)
            page = next(iter(data['query']['pages'].values()))
            text = None if 'missing' in page else page['revisions'][0]['slots']['main']['*']
            cache[key] = text
            return text
        except urllib.error.HTTPError as e:
            if e.code in (429, 503):
                retry = e.headers.get('Retry-After')
                time.sleep(int(retry) if retry and retry.isdigit() else 15 * (attempt + 1))
                continue
            print(f'  查詢失敗：{title}（{e}）', file=sys.stderr)
            return FAILED
        except Exception as e:
            time.sleep(5)
            if attempt == 4:
                print(f'  查詢失敗：{title}（{e}）', file=sys.stderr)
    return FAILED


def japanese_section(text: str) -> str:
    """只看 ==Japanese== 那一段（同一頁還有中文、韓文的發音）"""
    m = re.search(r'^==Japanese==\s*$(.*?)(?=^==[^=]|\Z)', text, re.M | re.S)
    return m.group(1) if m else ''


def templates(text: str, name: str) -> list[str]:
    """
    找出 {{name|...}} 的內容。參數裡常常夾著別的模板（acc_ref=<ref>{{R:…}}</ref>），
    要數括號才找得到真正的結尾
    """
    out, i = [], 0
    while (i := text.find('{{' + name, i)) != -1:
        after = text[i + 2 + len(name):i + 3 + len(name)]
        if after not in ('|', '}'):
            i += 2
            continue
        depth, j = 0, i
        while j < len(text) - 1:
            two = text[j:j + 2]
            if two == '{{':
                depth += 1; j += 2; continue
            if two == '}}':
                depth -= 1; j += 2
                if depth == 0:
                    break
                continue
            j += 1
        out.append(text[i + 2 + len(name):j - 2])
        i = j
    return out


def template_params(body: str) -> tuple[list[str], dict[str, str]]:
    """用最外層的 | 切參數（夾在 {{ }}、[[ ]] 裡的 | 不算）"""
    parts, depth, cur, k = [], 0, '', 0
    while k < len(body):
        two = body[k:k + 2]
        if two in ('{{', '[['):
            depth += 1; cur += two; k += 2; continue
        if two in ('}}', ']]'):
            depth -= 1; cur += two; k += 2; continue
        if body[k] == '|' and depth == 0:
            parts.append(cur); cur = ''
        else:
            cur += body[k]
        k += 1
    parts.append(cur)
    positional, named = [], {}
    for part in parts[1:]:
        eq = part.find('=')
        if eq != -1 and '{{' not in part[:eq] and '[[' not in part[:eq]:
            key, v = part.split('=', 1)
            named[key.strip()] = v.strip()
        else:
            positional.append(part.strip())
    return positional, named


def wiki_accents(value: str, reading: str) -> list[int]:
    """
    acc= 可以寫數字，也可以寫代號：h 平板（0）、a 頭高（1）、o 尾高（拍數）。
    n（中高）不知道降在第幾拍，不採用
    """
    out = []
    for token in re.split(r'[,\s]+', value or ''):
        if token.isdigit():
            out.append(int(token))
        elif token == 'h':
            out.append(0)
        elif token == 'a':
            out.append(1)
        elif token == 'o':
            out.append(mora_count(reading))
    return out


def clean_refs(value: str) -> list[str]:
    """
    acc_ref 的出處：通常是 DJR,NHK 這種代號；有時是 <ref>{{R:辭典名|…}}</ref>，取出辭典名。
    <ref name="…"/> 只是重複引用前面的，拿掉
    """
    value = re.sub(r'<!--.*?-->', '', value, flags=re.S)

    def ref_name(m):
        r = re.search(r'\{\{R:([^|}]+)', m.group(1))
        return r.group(1).removeprefix('ja:') if r else ''

    value = re.sub(r'<ref(?:\s[^>]*)?(?<!/)>(.*?)</ref>', ref_name, value, flags=re.S)
    value = re.sub(r'<ref[^>]*/>', '', value)
    return [x.strip() for x in value.split(',') if x.strip()]


POS_HEADINGS = {
    'Noun', 'Proper noun', 'Verb', 'Adjective', 'Adverb', 'Interjection', 'Pronoun', 'Phrase', 'Particle',
    'Suffix', 'Prefix', 'Counter', 'Numeral', 'Conjunction', 'Affix', 'Adnominal', 'Determiner', 'Proverb', 'Idiom',
}


def proper_noun_only(chunk: str) -> bool:
    """只有「Proper noun」的段落（人名、地名）：念法剛好一樣，但不是我們的詞"""
    pos = {h for h in re.findall(r'^=+\s*([^=\n]+?)\s*=+\s*$', chunk, re.M) if h in POS_HEADINGS}
    return pos == {'Proper noun'}


def alt_spellings(chunk: str) -> set[str]:
    """{{ja-kanjitab|alt=今日}}：這一段是哪些漢字的念法"""
    out = set()
    for body in templates(chunk, 'ja-kanjitab'):
        for x in template_params(body)[1].get('alt', '').split(','):
            out.add(x.split(':')[0].strip())
    return out


def relevant_chunks(section: str, mention: str | None) -> list[str]:
    """
    把頁面依 ===Etymology N=== 切段。假名頁常常同時放好幾個同音字（きょう：今日、京、経…），
    mention 有給的話，只留下 alt= 列了這個漢字的段落（寫在最前面的發音是共用的，也留著）
    """
    parts = re.split(r'^===\s*Etymology \d+\s*===\s*$', section, flags=re.M)
    pre, etyms = parts[0], parts[1:]
    chunks = [pre] + etyms
    if mention is not None:
        if any(alt_spellings(c) for c in chunks):
            hits = [e for e in etyms if mention in alt_spellings(e)]
            pre_hit = mention in alt_spellings(pre)
        else:
            hits = [e for e in etyms if mention in e]
            pre_hit = mention in pre
        chunks = [pre] + hits if hits else (chunks if pre_hit else [])
    return [c for c in chunks if not proper_noun_only(c)]


class Wiki:
    def __init__(self):
        self.acc: list[int] = []
        self.refs: list[str] = []
        self.seen: list[str] = []
        self.note = ''

    def add(self, accents: list[int], refs: list[str]):
        self.acc += [a for a in accents if a not in self.acc]
        self.refs += [r for r in refs if r not in self.refs]


def read_pron(section: str, title: str, reading: str, out: Wiki, mention: str | None = None):
    """
    {{ja-pron}}（有些頁面用 {{ja-IPA}}）裡讀音跟我們一樣的那幾條的 acc 和 acc_ref。
    第 1 個讀音用 acc=（或 acc1=），第 2 個用 acc2=…；假名頁可以不寫讀音，就是頁面標題
    """
    wanted = {reading, READING_ALIASES.get(reading, reading)}
    for chunk in relevant_chunks(section, mention):
        for name in ('ja-pron', 'ja-IPA'):
            for body in templates(chunk, name):
                positional, named = template_params(body)
                positional = [p for p in positional if p]
                if not positional and KANA_ONLY.fullmatch(title):
                    positional = [title]
                for i, r in enumerate(positional, 1):
                    r = clean_reading(r)
                    out.seen.append(r)
                    if r not in wanted:
                        continue
                    keys = [f'acc{i}'] + (['acc'] if i == 1 else [])
                    if i == 1:
                        # 只有一個讀音卻寫了 acc2、acc3：是同一個讀音的其他重音（難しい：acc1=0、acc2=4）
                        keys += [k for k in named if re.fullmatch(r'acc\d+', k) and int(k[3:]) > len(positional)]
                    for key in keys:
                        accents = wiki_accents(named.get(key, ''), reading)
                        if accents:
                            out.add(accents, clean_refs(named.get(f'{key}_ref', '')))


def read_page(title: str, word: str, reading: str, out: Wiki):
    """跟過去別的頁面查：漢字的字跟到假名頁時，只看寫了這個漢字的段落（たばこ → タバコ 不用）"""
    text = fetch(title)
    if isinstance(text, str):
        mention = word if KANA_ONLY.fullmatch(title) and not KANA_ONLY.fullmatch(word) else None
        read_pron(japanese_section(text), title, reading, out, mention)


def wiktionary(word: str, reading: str) -> Wiki:
    """
    先看單字本身的頁面；沒有的話跟著 {{ja-see|…}} 查一層（假名頁常常只寫「請看漢字那頁」，
    漢字頁也常常只寫「請看假名那頁」）；漢字頁還是沒有這個讀音，就直接查假名頁（今日 → きょう）
    """
    out = Wiki()
    text = fetch(word)
    if text is FAILED:
        out.note = '查詢失敗，重跑會再查'
        return out
    if text:
        section = japanese_section(text)
        read_pron(section, word, reading, out)
        if not out.acc:
            for body in templates(section, 'ja-see'):
                for target in template_params(body)[0][:8]:
                    read_page(target, word, reading, out)
    if not out.acc and not KANA_ONLY.fullmatch(word):
        read_page(reading, word, reading, out)
    if out.acc:
        return out
    if text is None and not out.seen:
        out.note = '沒有這個頁面'
    elif reading in out.seen:
        out.note = 'Wiktionary 有這個讀音，但沒有標重音'
    elif out.seen:
        out.note = f'Wiktionary 只有「{"、".join(dict.fromkeys(r for r in out.seen if r))}」的讀音'
    else:
        out.note = '頁面沒有日文發音'
    return out


# ---------- ja.wiktionary ----------
def ja_section(text: str) -> str:
    """ja.wiktionary 的日文段落：=={{ja}}==、=={{L|ja}}==；轉址過來的短頁面沒有標題，整頁都算"""
    m = re.search(r'^==\s*(?:\{\{(?:L\|)?ja\}\}|日本語)\s*==\s*$(.*?)(?=^==[^=]|\Z)', text, re.M | re.S)
    if m:
        return m.group(1)
    return '' if re.search(r'^==[^=]', text, re.M) else text


def ja_pointers(section: str) -> list[str]:
    """
    漢字頁常常只指向假名頁：'''[[おとこのひと]]''' 参照、「[[なにも]]」の漢字表記、
    '''[[おねがい]]'''の漢字表記、{{ja-wagokanji|ちかく}}
    """
    found = re.findall(r"\[\[([^\]|#]+)\]\]'*」?\s*(?:の漢字表記|参照)", section)
    found += re.findall(r'\{\{(?:ja-wagokanji|wagokanji of)\|([^}|]+)', section)
    return list(dict.fromkeys(f.strip() for f in found))


def ja_wiktionary(word: str, reading: str) -> Wiki:
    """
    ja.wiktionary 的重音也寫成 {{ja-pron|acc=…}}（假名頁不寫讀音，就是頁面標題）。
    先看單字本身的頁面，沒有就跟著「〜の漢字表記」「〜参照」到假名頁，再沒有就直接查假名頁
    """
    out = Wiki()
    text = fetch(word, 'ja')
    if isinstance(text, str):
        section = ja_section(text)
        read_pron(section, word, reading, out)
        for target in ja_pointers(section) if not out.acc else []:
            t = fetch(target, 'ja')
            if isinstance(t, str):
                read_pron(ja_section(t), target, reading, out)
    if not out.acc and not KANA_ONLY.fullmatch(word):
        t = fetch(reading, 'ja')
        if isinstance(t, str):
            read_pron(ja_section(t), reading, reading, out)
    return out


# ---------- 比對 ----------
def compare(u_acc: list[int], w_acc: list[int]):
    """回傳（狀態, 採用的重音, 備註）。部分相同：採用兩邊共同的，照 Wiktionary 列的順序取第一個"""
    if not u_acc or not w_acc:
        return MISSING, None, ''
    if set(u_acc) == set(w_acc):
        return OK, w_acc[0], ''
    common = [a for a in w_acc if a in u_acc]
    if common:
        return OK, common[0], f'部分相同，採用 {common[0]}'
    return DIFF, None, ''


class Check:
    """一個詞兩邊查的結果"""

    def __init__(self, word: str, reading: str, nodes=None, matched=None):
        if nodes is None:
            nodes, matched = unidic_nodes(word, reading)
        self.nodes = nodes
        self.u_shown = shown(nodes) if matched or len(nodes) > 1 else ''
        self.u_acc = accents_of(feat(nodes[0], 'aType')) if matched and len(nodes) == 1 else []
        self.notes = [] if matched else [f'UniDic 讀成「{kana_of(nodes)}」']
        self.wiki = wiktionary(word, reading)
        if self.wiki.note:
            self.notes.append(self.wiki.note)
        self.status, self.accent, note = compare(self.u_acc, self.wiki.acc)
        if note:
            self.notes.append(note)
        if len(nodes) > 1:
            self.status, self.accent = COMPOUND, None

    def summary(self) -> str:
        """辭書形／名詞那一欄的重音"""
        if self.accent is not None:
            return f'{self.accent}（{self.status}）'
        return f'UniDic {joined(self.u_acc) or "無"}／Wiktionary {joined(self.wiki.acc) or "無"}（{self.status}）'


# 〜ます形的重音核固定在「ま」（〜ません 在「せ」）：離結尾幾拍
MASU_TAILS = {'ます': 1, 'ません': 1, 'ました': 2}


def masu_tail(nodes) -> int | None:
    """後面接的是不是 ます／ませ+ん／まし+た"""
    tail = ''.join(n.surface for n in nodes)
    if nodes and all(feat(n, 'pos1') == '助動詞' for n in nodes):
        return MASU_TAILS.get(tail)
    return None


def masu_rule(nodes, reading: str):
    """
    單一動詞的〜ます形（UniDic 切成［動詞］＋ます）：重音核 = 拍數 − 1（〜ました 是 − 2）。
    名詞＋します（［名詞］＋し＋ます）：名詞是平板 → 核在「ま」；名詞不是平板 → 核 = 名詞的核。
    回傳（種類, 離結尾幾拍, 前面那個詞的節點）或 None
    """
    if len(nodes) >= 2 and feat(nodes[0], 'pos1') == '動詞':
        back = masu_tail(nodes[1:])
        if back:
            return 'verb', back, nodes[0]
    if len(nodes) >= 3 and feat(nodes[0], 'pos1') == '名詞' and feat(nodes[1], 'lemma') == '為る':
        back = masu_tail(nodes[2:])
        if back:
            return 'suru', back, nodes[0]
    return None


class Result:
    """CSV 的一列：check 是整個詞兩邊查的結果（不標的詞沒有查）"""

    def __init__(self, check: Check | None, status: str, accent: int | None = None,
                 base: str = '', base_acc: str = '', notes=()):
        self.check, self.status, self.accent = check, status, accent
        self.base, self.base_acc, self.notes = base, base_acc, list(notes)
        self.ja: Wiki | None = None  # 只有其他方法都查不到的才查 ja.wiktionary

    def cells(self, word: str, reading: str) -> list[str]:
        c = self.check
        return [
            word, reading,
            c.u_shown if c else '',
            joined(c.wiki.acc) if c else '',
            ','.join(c.wiki.refs) if c else '',
            joined(self.ja.acc) if self.ja else '',
            self.status,
            '' if self.accent is None else str(self.accent),
            self.base, self.base_acc,
            '；'.join(dict.fromkeys([*(c.notes if c else []), *self.notes])),
        ]


def suffix_accent(noun_acc: int, tail: str, n: int):
    """
    名詞後面接東西之後，整個詞的重音核（n 是整個詞的拍數）。回傳（重音, 備註）
      〜します：名詞是平板 → 核在「ま」；〜でした：名詞是平板 → 核在「で」
      名詞不是平板，或後面接的是〜に：核 = 名詞的核
    """
    if tail.startswith('し') and tail[1:] in MASU_TAILS:
        back, where = MASU_TAILS[tail[1:]], '「ま」' if tail[1:] != 'ません' else '「せ」'
    elif tail == 'でした':
        back, where = 2, '「で」'
    else:
        return noun_acc, f'名詞＋{tail}：核跟名詞一樣'
    if noun_acc == 0:
        return n - back, f'名詞是平板，核在{where}'
    return noun_acc, f'名詞是 {noun_acc}，核跟名詞一樣'


def noun_rule(noun: str, noun_reading: str, tail: str, n: int):
    """查名詞本身的重音（兩邊要一致）再套 suffix_accent。回傳（重音或 None, 名詞的 Check, 備註）"""
    lemma = Check(noun, noun_reading)
    if lemma.status != OK:
        note = f'名詞「{noun}」兩邊沒有一致的重音，套不了規則'
        if lemma.wiki.acc:
            guess, _ = suffix_accent(lemma.wiki.acc[0], tail, n)
            note += f'（只看 Wiktionary 的話，{noun} 是 {lemma.wiki.acc[0]}，照規則會是 {guess}）'
        return None, lemma, note
    accent, note = suffix_accent(lemma.accent, tail, n)
    return accent, lemma, note


def auto_classify(word: str, reading: str) -> Result:
    if word.startswith('〜'):
        return Result(None, SKIP, notes=['「〜」開頭的詞尾'])
    if word in NO_MARK:
        return Result(None, SKIP, notes=['人工決定不標'])
    nodes, matched = unidic_nodes(word, reading)
    if len(nodes) == 1 and feat(nodes[0], 'pos1') == '助詞':
        return Result(None, SKIP, notes=['助詞'])

    check = Check(word, reading, nodes, matched)
    if len(nodes) == 1:
        return Result(check, check.status, check.accent)

    n = mora_count(reading)  # 整個詞的拍數：重音核從整個詞的第一拍數起
    rule = masu_rule(nodes, reading) if matched else None
    ok_status = RULE
    if word in NOUN_HEAD:
        noun, noun_reading, ok_status = NOUN_HEAD[word]
        accent, lemma, note = noun_rule(noun, noun_reading, word[len(noun):], n)
        base_col, notes = f'{noun}（{noun_reading}）名詞', [note]
        if accent is not None:
            check.notes = []
    elif rule:
        kind, back, head = rule
        check.notes = []  # 整個〜ます形本來就很少有自己的頁面，「沒有這個頁面」不用寫
        if kind == 'verb':
            base, base_reading = feat(head, 'orthBase'), hira(feat(head, 'kanaBase'))
            lemma = Check(base, base_reading)
            accent, base_col, notes = n - back, f'{base}（{base_reading}）', []
            # 〜ます形那段的 aType 就是辭書形的重音；兩個不一樣，表示查辭書形時配到別的同音字（かける：掛ける／欠ける）
            token_acc = accents_of(feat(head, 'aType'))
            if lemma.accent is not None and token_acc and lemma.accent not in token_acc:
                notes.append(f'辭書形可能配到同音字（〜ます形那段是 {joined(token_acc)}）')
        else:
            noun, noun_reading = head.surface, hira(feat(head, 'kana'))
            accent, lemma, note = noun_rule(noun, noun_reading, word[len(noun):], n)
            base_col, notes = f'{noun}（{noun_reading}）名詞', [note]
    else:
        return Result(check, COMPOUND)

    if accent is None:
        return Result(check, COMPOUND, None, base_col, lemma.summary(), notes)
    w_acc = check.wiki.acc
    if w_acc and accent not in w_acc:
        return Result(check, DIFF, None, base_col, lemma.summary(),
                      [*notes, f'規則推出 {accent}，Wiktionary 是 {joined(w_acc)}'])
    if w_acc:
        notes.append(f'Wiktionary 也是 {accent}')
    return Result(check, ok_status, accent, base_col, lemma.summary(), notes)


def load_checked() -> dict[tuple[str, str], tuple[int, str]]:
    """
    checked.csv：查過辭典的重音（單字, 讀音, 重音, 出處, 目前的資料）。重音空白的列不算。
    用 Excel 編輯的話，存檔要選「CSV UTF-8（逗號分隔）」，不然日文會變成問號
    """
    if not CHECKED_FILE.exists():
        return {}
    try:
        rows = list(csv.DictReader(CHECKED_FILE.open(encoding='utf-8-sig', newline='')))
    except UnicodeDecodeError:
        sys.exit('checked.csv 不是 UTF-8：用 Excel 存檔時請選「CSV UTF-8（逗號分隔）」')
    out = {}
    for r in rows:
        word, reading, value = (r.get(k, '').strip() for k in ('單字', '讀音', '重音'))
        if not value:
            continue
        if not value.isdigit() or int(value) > mora_count(reading):
            sys.exit(f'checked.csv：「{word}」的重音要寫 0～{mora_count(reading)} 的數字（0 = 平板），現在是「{value}」')
        out[(word, reading)] = (int(value), r.get('出處', '').strip())
    return out


CHECKED = load_checked()


def classify(word: str, reading: str) -> Result:
    """
    查過辭典的（checked.csv）優先；再來是自動判斷，套用人工決定；複合詞 Wiktionary 有出處的直接採用；
    還是查不到的，再查 ja.wiktionary，跟 en.wiktionary 一樣才採用
    """
    r = auto_classify(word, reading)
    if (word, reading) in CHECKED:
        r.accent, source = CHECKED[(word, reading)]
        r.status = HUMAN
        r.notes.append(f'出處：{source}' if source else '人工確認（沒寫出處）')
        return r
    if word in MANUAL:
        r.status, r.accent = INFERRED, MANUAL[word]
    elif r.status == COMPOUND and r.check and r.check.wiki.refs:
        r.status, r.accent = WIKI_ONLY, r.check.wiki.acc[0]
    elif r.status in UNRESOLVED and r.check:
        r.ja = ja_wiktionary(word, reading)
        en = r.check.wiki.acc
        if r.ja.acc and en and set(r.ja.acc) == set(en):
            r.status, r.accent = TWO_WIKIS, en[0]
        elif r.ja.acc:
            r.notes.append(f'ja.wiktionary 是 {joined(r.ja.acc)}，en.wiktionary 是 {joined(en) or "無"}')
    if word in EXTRA_NOTES:
        r.notes.append(EXTRA_NOTES[word])
    return r


def speak_as_kanji(word: str, reading: str, accent: int) -> bool:
    """
    網站把單字念成假名，避免「何」這種多音字念錯。但假名單獨念的時候，語音可能配到別的同音字，
    念出別的重音（あめ：雨 頭高／飴 平板），跟畫的高低線對不上。
    假名單獨查不到這個重音、而漢字本身的讀音和重音都對得上的，朗讀改念漢字。
    假名被拆成好幾段（がくせい → が＋くせい）也可能念錯，但只有一個字的漢字（下、前、二）本身有好幾種念法，
    這種只在真的配到同音字時才改
    """
    if KANA_ONLY.fullmatch(word) or word.startswith('〜'):
        return False
    by_kana = tagger.nbestToNodeList(reading, 1)[0]
    kana_acc = accents_of(feat(by_kana[0], 'aType')) if len(by_kana) == 1 else []
    if accent in kana_acc:
        return False
    # 真的配到別的同音字：假名單獨是一個詞、而且有自己的重音（あめ → 飴）。配到助詞（に、は）不算
    homophone = len(by_kana) == 1 and bool(kana_acc)
    if not homophone and len(word) < 2:
        return False
    by_kanji = tagger.nbestToNodeList(word, 1)[0]
    return len(by_kanji) == 1 and kana_of(by_kanji) == reading and accent in accents_of(feat(by_kanji[0], 'aType'))


def main():
    words = json.loads(WORDS.read_text(encoding='utf-8'))
    # 測試用：python lookup.py 10 只查前 10 個，而且不寫進網站
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else None
    if limit:
        words = words[:limit]
    rows, accents, speak_kanji = [], {}, []
    for n, w in enumerate(words, 1):
        if n % 50 == 0:
            print(f'{n}/{len(words)}', file=sys.stderr)
        r = classify(w['word'], w['reading'])
        rows.append([*r.cells(w['word'], w['reading']), '、'.join(w['units'])])
        if r.accent is not None:
            accents[w['jp']] = r.accent
            if speak_as_kanji(w['word'], w['reading'], r.accent):
                speak_kanji.append(w['jp'])
        CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf-8')

    with REPORT.open('w', encoding='utf-8-sig', newline='') as f:
        out = csv.writer(f)
        out.writerow(['單字', '讀音', 'UniDic 重音', 'Wiktionary 重音', 'acc_ref（出處）', 'ja.wiktionary 重音', '狀態', '採用',
                      '辭書形／名詞', '辭書形／名詞的重音', '備註', '出現在'])
        out.writerows(rows)

    counts = {s: sum(1 for r in rows if r[6] == s) for s in STATUSES}
    print(f'共 {len(rows)} 個單字：' + '、'.join(f'{k} {v}' for k, v in counts.items()))
    if limit:
        return

    # 重音題對照用的字（飴、鼻…）：一樣兩個來源都查，一致的才收
    pair_accents = {}
    for p in json.loads(PAIR_WORDS.read_text(encoding='utf-8')) if PAIR_WORDS.exists() else []:
        c = Check(p['word'], p['reading'])
        if c.status == OK:
            pair_accents[p['jp']] = c.accent
        print(f'  對照用 {p["word"]}（{p["reading"]}）：{c.summary()}')
    CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf-8')
    pair_entries = '\n'.join(f'  {json.dumps(jp, ensure_ascii=False)}: {a},' for jp, a in pair_accents.items())

    entries = '\n'.join(f'  {json.dumps(jp, ensure_ascii=False)}: {a},' for jp, a in accents.items())
    OUT_TS.write_text(
        '/*\n'
        ' * 單字的重音：由 scripts/accent/lookup.py 產生，不要手動修改。\n'
        ' * 收 UniDic 和 Wiktionary 一致的、〜ます形照規則推出來的、複合詞採用 Wiktionary 有出處的、\n'
        ' * 照構詞規律推論的、ja／en 兩個 Wiktionary 一致的，和查過辭典的（checked.csv）；\n'
        ' * 其他的列在 scripts/accent/accent-report.csv 等人工確認。\n'
        ' * key 是單字（Vocab 第一欄），值是重音核的位置：0 = 平板，n = 第 n 拍之後下降。\n'
        ' */\n'
        f'export const ACCENTS: Record<string, number> = {{\n{entries}\n}};\n'
        '\n'
        '/**\n'
        ' * 朗讀時改念漢字的字：單字平常念假名（避免「何」這種多音字念錯），但這些字的假名單獨念，\n'
        ' * 會配到別的同音字、念出別的重音（あめ：雨 頭高／飴 平板）。漢字本身的讀音和重音都對得上\n'
        ' */\n'
        f'export const SPEAK_KANJI: ReadonlySet<string> = new Set({json.dumps(speak_kanji, ensure_ascii=False)});\n'
        '\n'
        '/** 聽音辨字重音題對照用的字（src/data/pitchPairs.ts，不在課程裡）：UniDic 和 Wiktionary 一致的才收 */\n'
        f'export const PAIR_ACCENTS: Record<string, number> = {{\n{pair_entries}\n}};\n',
        encoding='utf-8',
    )
    print(f'朗讀改念漢字：{"、".join(speak_kanji) or "無"}')


if __name__ == '__main__':
    main()
