"""
替課程單字查重音：UniDic（fugashi）和 Wiktionary 兩個來源都查，一致的才寫進網站。

用法（在專案根目錄）：
  pip install fugashi unidic-lite
  npx tsx scripts/accent/export-words.ts
  python scripts/accent/lookup.py

輸出：
  scripts/accent/accent-report.csv  全部單字的查詢結果，給人工確認（Excel 可直接開）
  src/data/accents.ts               只收「一致」的重音，網站用
Wiktionary 的回應快取在 scripts/accent/.cache.json，重跑不會重新下載。

重音的寫法：數字是重音核的位置，0 = 平板（沒有下降），n = 第 n 拍之後下降。
"""

import csv
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from fugashi import Tagger

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
WORDS = HERE / '.words.json'
CACHE = HERE / '.cache.json'
REPORT = HERE / 'accent-report.csv'
OUT_TS = ROOT / 'src' / 'data' / 'accents.ts'

API = 'https://en.wiktionary.org/w/api.php'
USER_AGENT = 'learn-japanese-accent-lookup/1.0 (personal Japanese study site; one-off batch at 1 request per second)'
DELAY = 1.0

OK, DIFF, MISSING, COMPOUND = '一致', '不一致', '缺資料', '複合詞，需確認'


def hira(s: str) -> str:
    """片假名轉平假名，ー 保留"""
    return ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)


def clean_reading(s: str) -> str:
    """Wiktionary 的讀音會夾 . ^ - % 空白這些標記，拿掉再比對"""
    return hira(re.sub(r'[.\^\-%\s　]', '', s))


def accents_of(value: str) -> list[int]:
    """「0」「1,0」「2」→ [0]、[1, 0]、[2]"""
    return [int(x) for x in re.findall(r'\d+', value or '')]


# ---------- UniDic ----------
tagger = Tagger()


def unidic(word: str, reading: str):
    """回傳 (重音列表, 欄位顯示文字, 是否切成多個詞, 備註)"""
    toks = list(tagger(word))
    if len(toks) != 1:
        shown = ' + '.join(f'{t.surface}:{getattr(t.feature, "aType", None) or "*"}' for t in toks)
        return [], shown, True, ''
    t = toks[0]
    kana = getattr(t.feature, 'kana', None) or ''
    a_type = getattr(t.feature, 'aType', None) or ''
    if hira(kana) != reading:
        return [], '', False, f'UniDic 讀成「{hira(kana)}」'
    acc = accents_of(a_type)
    return acc, ','.join(map(str, acc)), False, ''


# ---------- Wiktionary ----------
cache: dict[str, str | None] = json.loads(CACHE.read_text(encoding='utf-8')) if CACHE.exists() else {}
last_request = 0.0


FAILED = object()


def fetch(title: str):
    """
    取頁面原始碼（wikitext）。沒有這個頁面回傳 None；連不上回傳 FAILED（不寫進快取，下次重跑會再查）。
    每次請求至少間隔 1 秒；被限速（429）時照 Retry-After 等，最多試 5 次
    """
    global last_request
    if title in cache:
        return cache[title]
    params = {'action': 'query', 'prop': 'revisions', 'rvprop': 'content', 'rvslots': 'main', 'format': 'json', 'titles': title}
    url = f'{API}?{urllib.parse.urlencode(params)}'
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
            cache[title] = text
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


SMALL = 'ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ'


def mora_count(reading: str) -> int:
    return sum(1 for c in reading if c not in SMALL)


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


def pron_accents(section: str, word: str, reading: str, found: list[int], readings_seen: list[str]):
    for body in templates(section, 'ja-pron'):
        positional, named = template_params(body)
        if not positional and re.fullmatch(r'[ぁ-ゖァ-ヶー]+', word):
            positional = [word]  # 假名的頁面可以不寫讀音
        for i, r in enumerate(positional, 1):
            readings_seen.append(clean_reading(r))
            if clean_reading(r) != reading:
                continue
            # 第 i 個讀音的重音寫在 acc{i}（第 1 個也可以寫 acc）
            values = [named.get(f'acc{i}') or (named.get('acc', '') if i == 1 else '')]
            if i == 1:
                # 只有一個讀音卻寫了 acc2、acc3：是同一個讀音的其他重音（難しい：acc1=0、acc2=4）
                values += [v for k, v in named.items() if re.fullmatch(r'acc\d+', k) and int(k[3:]) > len(positional)]
            for value in values:
                for a in wiki_accents(value, reading):
                    if a not in found:
                        found.append(a)


def wiktionary(word: str, reading: str):
    """
    {{ja-pron}} 裡讀音跟我們一樣的那幾條的 acc（第 1 個讀音用 acc=，第 2 個用 acc2=…）。
    假名的頁面常常只有 {{ja-see|今日は}}，發音寫在漢字那頁：跟過去查一層
    """
    text = fetch(word)
    if text is FAILED:
        return [], '查詢失敗，重跑會再查'
    if text is None:
        return [], '沒有這個頁面'
    section = japanese_section(text)
    found: list[int] = []
    readings_seen: list[str] = []
    pron_accents(section, word, reading, found, readings_seen)
    if not found:
        for body in templates(section, 'ja-see'):
            for target in template_params(body)[0][:3]:
                t = fetch(target)
                if isinstance(t, str):
                    pron_accents(japanese_section(t), word, reading, found, readings_seen)
    if found:
        return found, ''
    if reading in readings_seen:
        return [], 'Wiktionary 有這個讀音，但沒有標重音'
    if readings_seen:
        return [], f'Wiktionary 只有「{"、".join(dict.fromkeys(r for r in readings_seen if r))}」的讀音'
    return [], '頁面沒有日文發音'


def main():
    words = json.loads(WORDS.read_text(encoding='utf-8'))
    # 測試用：python lookup.py 10 只查前 10 個，而且不寫進網站
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else None
    if limit:
        words = words[:limit]
    rows, accents = [], {}
    for n, w in enumerate(words, 1):
        word, reading = w['word'], w['reading']
        if n % 50 == 0:
            print(f'{n}/{len(words)}', file=sys.stderr)
        u_acc, u_shown, compound, u_note = unidic(word, reading)
        w_acc, w_note = wiktionary(word, reading)
        if compound:
            status = COMPOUND
        elif not u_acc or not w_acc:
            status = MISSING
        elif set(u_acc) == set(w_acc):
            status = OK
            accents[w['jp']] = w_acc[0]
        else:
            status = DIFF
            if set(u_acc) & set(w_acc):
                u_note = '部分相同：' + ','.join(str(a) for a in u_acc if a in w_acc)
        rows.append([word, reading, u_shown, ','.join(map(str, w_acc)), status, '；'.join(x for x in [u_note, w_note] if x), '、'.join(w['units'])])
        CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding='utf-8')

    with REPORT.open('w', encoding='utf-8-sig', newline='') as f:
        out = csv.writer(f)
        out.writerow(['單字', '讀音', 'UniDic 重音', 'Wiktionary 重音', '狀態', '備註', '出現在'])
        out.writerows(rows)

    counts = {s: sum(1 for r in rows if r[4] == s) for s in (OK, DIFF, MISSING, COMPOUND)}
    print(f'共 {len(rows)} 個單字：' + '、'.join(f'{k} {v}' for k, v in counts.items()))
    if limit:
        return

    entries = '\n'.join(f'  {json.dumps(jp, ensure_ascii=False)}: {a},' for jp, a in accents.items())
    OUT_TS.write_text(
        '/*\n'
        ' * 單字的重音：由 scripts/accent/lookup.py 產生，不要手動修改。\n'
        ' * 只收 UniDic 和 Wiktionary 一致的；其他的列在 scripts/accent/accent-report.csv 等人工確認。\n'
        ' * key 是單字（Vocab 第一欄），值是重音核的位置：0 = 平板，n = 第 n 拍之後下降。\n'
        ' */\n'
        f'export const ACCENTS: Record<string, number> = {{\n{entries}\n}};\n',
        encoding='utf-8',
    )


if __name__ == '__main__':
    main()
