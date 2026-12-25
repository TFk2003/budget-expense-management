"""Read budget workbooks without modifying them. Produces a review bundle."""
import argparse, csv, hashlib, json, re, zipfile
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path

NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
M = '{' + NS + '}'
REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
MONTHS = 'January February March April May June July August September October November December'.split()
PHYSICAL = {'wallet', 'bank', 'home', 'trade', 'ami', 'father'}
HEADERS = {'wallet':'wallet','bank':'bank','ami':'ami','father':'father','home':'home','trade':'trade'}

def number(value):
    try:
        n = Decimal(str(value))
        if not n.is_finite() or n != n.quantize(Decimal('0.01')):
            return None
        return n
    except (InvalidOperation, ValueError):
        return None

def money(n):
    return format(n, '.2f')

def excel_date(value, epoch):
    n = number(value)
    if n is None or n != n.to_integral_value() or n < 20000 or n > 100000:
        return None
    return (epoch + timedelta(days=int(n))).date().isoformat()

def month_name(name):
    match = re.fullmatch(r'(' + '|'.join(MONTHS) + r')\s*(\d{4})', name.strip(), re.I)
    if not match:
        return None
    month = [m.lower() for m in MONTHS].index(match[1].lower()) + 1
    return f'{match[2]}-{month:02d}'

def read_sheets(path):
    with zipfile.ZipFile(path) as z:
        shared = []
        if 'xl/sharedStrings.xml' in z.namelist():
            shared = [''.join(t.text or '' for t in item.iter(M+'t'))
                      for item in ET.fromstring(z.read('xl/sharedStrings.xml'))]
        book = ET.fromstring(z.read('xl/workbook.xml'))
        props = book.find(M+'workbookPr')
        epoch = datetime(1904, 1, 1) if props is not None and props.get('date1904') in ('1','true') else datetime(1899, 12, 30)
        rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        targets = {r.get('Id'): r.get('Target') for r in rels}
        for sheet in book.find(M+'sheets'):
            target = targets[sheet.get(REL)]
            target = target.lstrip('/') if target.startswith('/') else 'xl/' + target
            root = ET.fromstring(z.read(target))
            rows = []
            for row in root.findall('.//' + M+'sheetData/'+M+'row'):
                cells = {}
                for c in row.findall(M+'c'):
                    ref = c.get('r', '')
                    col = re.sub(r'\d', '', ref)
                    v, inline = c.find(M+'v'), c.find(M+'is')
                    val = v.text if v is not None and v.text is not None else ''
                    if c.get('t') == 's' and val:
                        val = shared[int(val)]
                    if inline is not None:
                        val = ''.join(t.text or '' for t in inline.iter(M+'t'))
                    if val != '' or c.find(M+'f') is not None or c.get('t') == 'e':
                        cells[col] = (val, c.get('t'), c.find(M+'f') is not None)
                if cells:
                    rows.append((int(row.get('r')), cells))
            yield sheet.get('name'), rows, epoch

def val(cells, col):
    return cells.get(col, ('', None, False))[0]

def suggest(desc, amount, delta):
    """Return a proposal only. A reviewer must approve every imported row."""
    physical = {k:v for k,v in delta.items() if k not in ('father','ami','nani')}
    father, ami = delta.get('father', Decimal(0)), delta.get('ami', Decimal(0))
    if amount is None or not delta:
        return None
    if desc == 'ami remaining' and father == amount and ami == -amount and not physical:
        return ('ami_settlement', '', '')
    if amount <= 0:
        return None
    if len(physical) == 2 and not father and not ami:
        neg = [k for k,v in physical.items() if v == -amount]
        pos = [k for k,v in physical.items() if v == amount]
        if len(neg) == len(pos) == 1 and len(delta) == 2:
            return ('transfer', neg[0], pos[0])
    if len(physical) != 1 or len(delta) != 1 + int(bool(father)) + int(bool(ami)):
        return None
    account, change = next(iter(physical.items()))
    if change == -amount:
        if father == amount and not ami: return ('father_expense', account, '')
        if ami == amount and not father: return ('ami_expense', account, '')
        if not father and not ami:
            if desc == 'nani': return ('nani_expense', account, '')
            if any(word in desc for word in ('nani','mamoo','khala')): return None
            if desc not in ('received','recieved','transfer','used money','salary','gift','prize','ami remaining'):
                return ('personal_expense', account, '')
    if change == amount:
        if father == -amount and not ami: return ('father_received', account, '')
        if ami == -amount and not father: return ('ami_received', account, '')
        if not father and not ami:
            if desc in ('received','recieved'): return ('nani_received', account, '')
            if desc in ('salary','gift','prize'): return ('income', account, '')
    return None

def personal_rows(sheet, rows, epoch, source):
    month = month_name(sheet)
    if not month or not rows:
        return [], None
    headers = {str(val(rows[0][1], c)).strip().lower(): c for c in rows[0][1]}
    if not all(x in headers for x in ('date','expense','amount')):
        return [], {'sheet':sheet, 'month':month, 'opening':{}, 'closing':{}, 'issues':[{'issue':'Unrecognized monthly headers'}]}
    cols = {key:headers[name] for name,key in HEADERS.items() if name in headers}
    if not cols:
        return [], {'sheet':sheet, 'month':month, 'opening':{}, 'closing':{}, 'issues':[{'issue':'No recognized account columns'}]}
    prev, current_date, result, issues = {}, None, [], []
    opening = {}
    for rownum, cells in rows[1:]:
        day = excel_date(val(cells, headers['date']), epoch)
        if day: current_date = day
        desc = str(val(cells, headers['expense'])).strip()
        amount = number(val(cells, headers['amount']))
        after = dict(prev)
        bad = []
        for key, col in cols.items():
            raw = val(cells, col)
            if raw != '':
                value = number(raw)
                if value is None: bad.append('Invalid cached ' + key)
                else: after[key] = value
            elif col in cells and cells[col][2]:
                bad.append('Missing cached formula for ' + key)
        if not opening and after:
            opening = dict(after)
        delta = {k:after[k]-prev[k] for k in after if k in prev and after[k] != prev[k]}
        new = [k for k in after if k not in prev]
        if desc and amount is not None and rownum > 2:
            local_issues = list(bad)
            if not current_date or not current_date.startswith(month): local_issues.append('Date missing or outside sheet month')
            if new: local_issues.append('First observed balance for ' + ', '.join(new))
            proposal = suggest(desc.lower(), amount, delta) if not local_issues else None
            if not proposal: local_issues.append('Needs classification or balance review')
            date = current_date
            if desc.lower() == 'ami remaining' and proposal:
                y, m = map(int, month.split('-'))
                import calendar
                date = f'{month}-{calendar.monthrange(y,m)[1]:02d}'
            result.append({'source_id':f'personal|{sheet}|{rownum}', 'source':'personal', 'sheet':sheet, 'row':rownum,
                'month':month, 'date':date, 'description':desc, 'amount':money(amount),
                'deltas':{k:money(v) for k,v in delta.items()}, 'suggestion':proposal, 'issues':local_issues})
        elif delta:
            issues.append({'row':rownum, 'issue':'Balance changed without a recognized transaction',
                           'deltas':{k:money(v) for k,v in delta.items()}})
        elif desc and rownum > 2 and val(cells, headers['amount']) != '' and amount is None:
            issues.append({'row':rownum, 'issue':'Amount has no usable cached number'})
        prev = after
    summary = {'sheet':sheet, 'month':month, 'opening':{k:money(v) for k,v in opening.items()},
               'closing':{k:money(v) for k,v in prev.items()}, 'issues':issues}
    return result, summary

def father_rows(sheet, rows, epoch, source):
    if sheet.strip().lower() != 'balance sheet' or not rows:
        return []
    headers = {str(val(rows[0][1], c)).strip().lower():c for c in rows[0][1]}
    needed = ['date','provider','expense type','incoming','outgoing']
    if not all(k in headers for k in needed):
        return []
    result = []
    for rownum, cells in rows[1:]:
        day = excel_date(val(cells, headers['date']), epoch)
        incoming = number(val(cells, headers['incoming'])) or Decimal(0)
        outgoing = number(val(cells, headers['outgoing'])) or Decimal(0)
        provider = str(val(cells, headers['provider'])).strip()
        if not day or not provider or not (incoming or outgoing):
            continue
        desc = str(val(cells, headers.get('expenses nature', 'E')) or val(cells, headers['expense type'])).strip()
        kind = 'father_received' if incoming > 0 and not outgoing else 'father_expense' if outgoing > 0 and not incoming else None
        amount = incoming if kind == 'father_received' else outgoing
        result.append({'source_id':f'{source}|{sheet}|{rownum}', 'source':source, 'sheet':sheet, 'row':rownum,
          'month':day[:7], 'date':day, 'description':desc or str(val(cells, headers['expense type'])),
          'amount':money(amount), 'provider':provider, 'deltas':{}, 'suggestion':(kind,'','') if kind else None,
          'issues':['Reference only. Confirm owner and payment account; check for duplicates.']})
    return result

def main():
    p = argparse.ArgumentParser()
    for name in ('personal','father','legacy','out'): p.add_argument('--'+name, required=True)
    args = p.parse_args()
    out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
    records, summaries, files = [], [], {}
    for role in ('personal','father','legacy'):
        path = Path(getattr(args,role)).resolve()
        files[role] = {'path':str(path), 'name':path.name, 'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}
        for sheet, rows, epoch in read_sheets(path):
            if role == 'personal':
                data, summary = personal_rows(sheet, rows, epoch, role)
                records.extend(data)
                if summary: summaries.append(summary)
            else:
                records.extend(father_rows(sheet, rows, epoch, role))
    possible = {}
    for r in records:
        if r['source'] == 'personal' and r['suggestion']:
            key = (r['date'], r['amount'], r['suggestion'][0])
            possible.setdefault(key, []).append(r['source_id'])
    for r in records:
        if r['source'] != 'personal' and r['suggestion']:
            r['possible_personal_matches'] = possible.get((r['date'],r['amount'],r['suggestion'][0]), [])
    by_sheet = {}
    for r in records:
        if r['source'] == 'personal':
            by_sheet.setdefault(r['sheet'], []).append(r)
    previous = None
    for summary in sorted(summaries, key=lambda s: s.get('month', '')):
        if 'opening' not in summary:
            continue
        totals = {k:Decimal(0) for k in summary['opening']}
        for r in by_sheet.get(summary['sheet'], []):
            for k, value in r['deltas'].items():
                totals[k] = totals.get(k, Decimal(0)) + Decimal(value)
        summary['unexplained'] = {k:money(Decimal(v)-Decimal(summary['opening'].get(k,'0'))-totals.get(k,Decimal(0)))
            for k,v in summary['closing'].items()
            if Decimal(v)-Decimal(summary['opening'].get(k,'0'))-totals.get(k,Decimal(0)) != 0}
        summary['carry_differences'] = {}
        if previous:
            y, m = map(int, previous['month'].split('-'))
            following = f'{y + (m == 12):04d}-{m % 12 + 1:02d}'
            if following == summary['month']:
                summary['carry_differences'] = {k:money(Decimal(v)-Decimal(previous['closing'][k]))
                    for k,v in summary['opening'].items() if k in previous['closing'] and Decimal(v) != Decimal(previous['closing'][k])}
        previous = summary
    bundle = {'version':1,'files':files,'summaries':summaries,'records':records}
    (out/'preview.json').write_text(json.dumps(bundle, indent=2, ensure_ascii=False), encoding='utf-8')
    fields = ['source_id','source','sheet','row','evidence','issues','possible_matches','approve','owner_id','kind','date','description','amount','account','target','income_kind','parts_json','duplicate_reason','skip_reason']
    with (out/'review.csv').open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=fields); writer.writeheader()
        for r in records:
            kind, account, target = r['suggestion'] or ('','','')
            writer.writerow(dict(source_id=r['source_id'], source=r['source'], sheet=r['sheet'], row=r['row'],
                evidence='; '.join(k+'='+v for k,v in r['deltas'].items()), issues='; '.join(r['issues']),
                possible_matches='; '.join(r.get('possible_personal_matches', [])), approve='review' if r['source'] == 'personal' else 'skip',
                owner_id='', kind=kind, date=r['date'] or '', description=r['description'], amount='' if kind == 'ami_settlement' else r['amount'],
                account=account, target=target, income_kind=r['description'].lower() if kind == 'income' else '',
                parts_json='', duplicate_reason='', skip_reason='Reference only' if r['source'] != 'personal' else ''))
    counts = Counter(r['source'] for r in records)
    print(json.dumps({'rows':dict(counts),'monthly_sheets':len(summaries),
      'personal_needing_review':sum(r['source']=='personal' and not r['suggestion'] for r in records),
      'unexplained_months':sum(bool(x.get('unexplained')) for x in summaries),
      'carry_mismatch_months':sum(bool(x.get('carry_differences')) for x in summaries),
      'unlabelled_issues':sum(len(x.get('issues',[])) for x in summaries),
      'father_possible_matches':sum(r['source']=='father' and bool(r.get('possible_personal_matches')) for r in records),
      'output':str(out)}, indent=2))

if __name__ == '__main__': main()
