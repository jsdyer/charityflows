"""Generate crawlable reports from the same accounts and fiscal-year rules as the comparison."""
import json
from html import escape as esc
from urllib.parse import urlencode
from xml.etree import ElementTree as ET

ROOT = 'https://coolcode.ca/charityflows/'


def link(label, href, cls=''):
    return f'<a class="{cls}" href="{esc(href)}">{esc(label)}</a>'


def money(n):
    if n is None:
        return '—'
    return ('−' if n < 0 else '') + '$' + f'{abs(n)//100:,}' + (f'.{abs(n)%100:02}' if n%100 else '')


def single(account, year):
    hits = [r for r in account['rows'] if r[0][:4] == str(year)]
    return hits[0] if len(hits) == 1 else None


def filing(bn, row=None):
    return '../../#charity=' + bn + (f'&period={row[0]}_{row[1]}' if row else '')


def page(path, title, description, heading, body, built, article=True):
    url = ROOT + path
    kind = 'Article' if article else 'CollectionPage'
    meta = {'@context':'https://schema.org','@type':kind,'headline':title,'url':url,
            'description':description,'inLanguage':'en-CA',
            'author':{'@type':'Person','name':'Jeffrey Dyer','url':'https://coolcode.ca/about/'},
            'isPartOf':{'@type':'WebSite','name':'CoolCode.ca','url':'https://coolcode.ca/'}}
    schema = json.dumps(meta,ensure_ascii=False).replace('<',r'\u003c')
    return f'''<!doctype html>
<html lang="en-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)} · Charity Flows</title><link rel="canonical" href="{url}">
<meta name="description" content="{esc(description)}">
<meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(description)}">
<meta property="og:type" content="{'article' if article else 'website'}"><meta property="og:url" content="{url}">
<link rel="icon" type="image/svg+xml" href="../../giving.svg"><meta name="theme-color" content="#163e4e">
<link rel="stylesheet" href="../../common.css"><link rel="stylesheet" href="../interior.css"><link rel="stylesheet" href="../reports.css?v=4">
<script type="application/ld+json">{schema}</script>
<script defer src="/assets/tool-metrics.js" referrerpolicy="no-referrer"></script></head>
<body data-no-coolcode-discovery><a href="#main" class="skip">Skip to {'report' if article else 'groups'}</a>
<header><nav class="wrap mast" aria-label="Charity Flows"><a href="../../">← Charity Flows</a><a href="../reports/">Group reports</a><a href="../../disbursement-quota/">Spending rules</a><a href="/">CoolCode.ca</a></nav>
<div class="byline"><div class="wrap"><p class="kicker">{'Group report' if article else 'Charity Flows'}</p><h1>{esc(heading)}</h1>
<p class="stamp">By Jeffrey Dyer · Updated <time data-coolcode-data-date datetime="{built}">{built}</time> UTC</p></div></div></header>
<main class="wrap" id="main">{body}</main>
<footer class="wrap"><p data-coolcode-commitments>No CoolCode account · No ads · <a href="/about/#our-commitments">How CoolCode works</a></p></footer>
</body></html>'''


def comparison(key, start, end):
    return '../?' + urlencode(dict(group=key, year=end, **{'from':start}))


def report(g, accounts, manifest, start, end):
    name, key = g['title'], g['id']
    local = [m for m in g['members'] if m['role']=='chapter']
    other = [m for m in g['members'] if m['role']!='chapter']
    def amount(m, year, field=2):
        r = single(accounts[m['bn']],year)
        return r[field] if r else None
    ranked = sorted(local,key=lambda m:(amount(m,end) is None,-(amount(m,end) or 0),m['label']))
    usable = [m for m in ranked if amount(m,end) is not None]
    paired = [m for m in usable if amount(m,start) is not None]
    total = sum(amount(m,end) for m in usable) if usable else None
    title = f'{name} revenue, spending and assets, {start}–{end}'
    desc = f'Compare {len(local)} Canadian charity accounts for {name}. See revenue, spending and assets, check which returns are missing and open individual CRA filings.'
    query = comparison(key, start, end)
    body = [f'<article class="sheet"><p class="lead">{esc(g["description"])}</p>',
            '<nav class="links">'+link('Compare years →',query,'go')+link('View map',query+'#chapter-map')+link('See individual returns','#returns')+'</nav>',
            f'<section class="numbers"><div><small>{end} reported revenue</small><strong>{money(total)}</strong>{len(usable)} of {len(local)} selected accounts</div>']
    if paired:
        a,b = [sum(amount(m,y) for m in paired) for y in (start,end)]
        delta = b-a
        change = (f'{delta/a:+.1%}' if a>0 else money(delta))
        body.append(f'<div><small>Change from {start} to {end}</small><strong>{change}</strong>{len(paired)} accounts with both figures</div>')
    body.append('</section><h2>Where did revenue change?</h2>')
    if paired:
        up = sum(amount(m,end)>amount(m,start) for m in paired)
        down = sum(amount(m,end)<amount(m,start) for m in paired)
        steady = len(paired)-up-down
        body.append(f'<p>Across the same {len(paired)} accounts, reported revenue went from {money(a)} in {start} to {money(b)} in {end}.</p>')
        body.append('<div class="movement" aria-hidden="true">')
        for kind, n in [('up',up), ('down',down), ('steady',steady)]:
            if n:
                body.append(f'<span class="{kind}" style="flex:{n}"></span>')
        body.append('</div><div class="movement-key">')
        for kind, n, direction in [('up',up,'increased'), ('down',down,'decreased'), ('steady',steady,'stayed level')]:
            if n:
                body.append(f'<span class="{kind}">{n} {direction}</span>')
        body.append('</div>')
        for direction, label in [(1,'increase'),(-1,'decrease')]:
            m=max(paired,key=lambda m:direction*(amount(m,end)-amount(m,start)))
            x,y=amount(m,start),amount(m,end)
            if direction*(y-x)>0:
                anchor=link(m['label'],filing(m['bn'],single(accounts[m['bn']],end)))
                body.append(f'<p>{anchor} had the largest dollar {label}, from {money(x)} to {money(y)}. The difference was {money(abs(y-x))}.</p>')
    else:
        body.append('<p>No selected account has a single usable revenue figure in both years.</p>')
    if len(usable)>=2 and total>0 and all(amount(m,end)>=0 for m in usable):
        first=usable[0]
        share=amount(first,end)/total
        body.append(f'<p>In {end}, {esc(first["label"])} reported the most revenue at {money(amount(first,end))}, or {share:.1%} of the amount shown for that year.</p>')
    # A second lens on the same accounts. Coverage is specific to the measure.
    field = 4 if key in ('community-foundations','rasc','childrens-hospitals','u15','alzheimer','habitat') else 3
    metric = 'assets' if field==4 else 'spending'
    figures = sorted((m for m in local if amount(m,end,field) is not None),
                     key=lambda m: -amount(m,end,field))
    if figures:
        values = [amount(m,end,field) for m in figures]
        middle = len(values)//2
        median = (values[middle]+values[(len(values)-1)//2])/2
        anchor = link(figures[0]['label'],filing(figures[0]['bn'],single(accounts[figures[0]['bn']],end))+f'&measure={field}')
        body.append(f'<h2>How does {metric} compare?</h2>' if field==3 else '<h2>How large are the reported assets?</h2>')
        body.append(f'<p>Among the {len(figures)} accounts with a figure for {end}, the median for {metric} was {money(round(median))}. {anchor} reported the highest amount at {money(values[0])}. '
                    +link('Compare '+metric+' across the group →',query+'&metric='+metric)+'</p>')
        if field==4:
            body.append('<p>Assets can include buildings, investments and restricted funds. Only part of the total may be available for current programs.</p>')
    body.append('<p>These sums cover the selected registrations. Transfers between them can appear twice. Figures are Canadian dollars before inflation adjustments. A large change can reflect a one-time gift, a merger or a short filing period. Check the return before drawing conclusions.</p>')
    body.append(f'<h2 id="returns">Individual returns</h2><p>Ordered by {end} revenue. Choose a figure to open its fiscal period. A dash means a figure is unavailable or several returns ended that year. Reported zeros appear as $0.</p>')
    columns=[(start,2,'Revenue'),(end,2,'Revenue'),(end,3,'Spending'),(end,4,'Assets')]
    body.append('<table><thead><tr><th scope="col">Registration</th>'+''.join(f'<th scope="col">{y}<br>{label}</th>' for y,_,label in columns)+'</tr></thead><tbody>')
    peak=max([1]+[amount(m,end) or 0 for m in ranked])
    for m in ranked:
        bn=m['bn']
        account=accounts[bn]
        subtitle=' · '.join(filter(None,[account['name'],account['city'],account['province'],bn]))
        body.append('<tr><th scope="row">'+link(m['label'],filing(bn))+'<small>'+esc(subtitle)+'</small></th>')
        for y,field,label in columns:
            r=single(account,y)
            n=amount(m,y,field)
            cell=link(money(n),filing(bn,r)+f'&measure={field}') if n is not None else '—'
            bar=f'<i aria-hidden="true" style="width:{100*n/peak:.3f}%"></i>' if y==end and field==2 and n and n>0 else ''
            body.append(f'<td><span>{y} {label}</span>{cell}{bar}</td>')
        body.append('</tr>')
    body.append('</tbody></table>')
    if other:
        body.append('<h2 id="outside">Outside these totals</h2><ul>')
        for m in other:
            if m['bn']:
                line=link(m['label'],filing(m['bn']))+' · '+link('Include the national office',query+'&national=1')
            else:
                line=link(m['label'],m['url'])+' · No separate match'
            body.append('<li>'+line+('. '+esc(m['note']) if m.get('note') else '')+'</li>')
        body.append('</ul>')
    body.append('<h2>How the names were matched</h2><p>Each registration number appears once. The comparison follows this selection back through earlier filings, including years before a name or affiliation changed. Some offices share a return. An unmatched organization may still have income. The year is the calendar year when the fiscal period ended.</p>')
    body.append('<details><summary>Check individual matches and exceptions</summary><ul>')
    for m in local:
        body.append('<li>'+link(m['label'],m['url'])+' · '+m['bn']+(' · '+esc(m['note']) if m.get('note') else '')+'</li>')
    body.append('</ul></details><h3>Sources</h3><ul>')
    for source in g['sources']:
        body.append('<li>'+link(source['label'],source['url'])+'</li>')
    editions=sorted({str(r[1]) for m in local for y in (start,end) if (r:=single(accounts[m['bn']],y))})
    for y in editions:
        body.append('<li>'+link('Canada Revenue Agency · T3010 package '+y,manifest['sources'][y])+'</li>')
    latest=max(manifest['sources'])
    body.append(f'</ul><p>The {latest} package can still gain returns, so this report uses {end} for the comparison. Explore other years in the interactive view. Selection reviewed {esc(g.get("reviewed","December 4, 2026"))}.</p><nav class="links">'+link('Explore this group',query,'go')+link('Browse all reports','../reports/')+link('Make a custom group','../?build=1#builder')+'</nav></article>')
    return page('groups/'+key+'/',title,desc,name+' finances',''.join(body),manifest['built']),len(local),len(usable),total


def write(dist, groups, accounts, manifest):
    end=int(max(manifest['sources']))-1
    start=end-5
    paths=['','groups/','groups/reports/','disbursement-quota/','nonprofits/']
    cards=[]
    directory={}
    shortcuts=[]
    for g in groups:
        slug=g['id']
        if slug in ('reports','custom'):
            raise ValueError('Reserved group name')
        path='groups/'+slug+'/'
        paths.append(path)
        html,count,usable,total=report(g,accounts,manifest,start,end)
        (dist/path).mkdir(exist_ok=True)
        (dist/path/'index.html').write_text(html)
        group_names=' '.join([g['title'],slug,*g.get('aliases',[])])
        directory[slug]=dict(names=group_names, members=[])
        for m in g['members']:
            account=accounts.get(m['bn'],{})
            row=single(account,end) if account else None
            directory[slug]['members'].append([
                m['label'],m['bn'],m['role'],account.get('province'),account.get('city'),
                money(row[2]) if row else '—',f'{row[0]}_{row[1]}' if row else '',
                account.get('name'),*m.get('aliases',[])
            ])
        map_url = comparison(slug, start, end) + '#chapter-map'
        cards.append(f'''<article class="card" data-group="{slug}" data-count="{count}">
<h2><a class="map-link" href="{esc(map_url)}" aria-label="{esc(g['title'])} map">{esc(g["title"])}</a></h2><p class="scope-description">{esc(g["description"])}</p>
<div class="group-total"><b>{money(total)}</b> in {end} revenue
<small>{usable} of {count} accounts with a figure</small><span aria-hidden="true"><i style="width:{100*usable/count:.2f}%"></i></span></div>
<div class="matches" hidden></div><div class="links"><a class="map-link go" href="{esc(map_url)}" aria-label="Open map for {esc(g['title'])}">Open map →</a><a href="../{slug}/" aria-label="Read report for {esc(g['title'])}">Read report</a><a class="compare-link" href="{esc(comparison(slug,start,end))}" aria-label="Compare years for {esc(g['title'])}">Compare years</a></div></article>''')
        numbers=' '.join(m['bn'] for m in g['members'] if m['bn'])
        aliases=' '.join([g['title'],slug,*g.get('aliases',[]),*(word for m in g['members'] for word in [m['label'],*m.get('aliases',[])])])
        names={m['bn']:[m['label'],*m.get('aliases',[])] for m in g['members'] if m['bn']}
        labels=esc(json.dumps(names,ensure_ascii=False,separators=(',',':')))
        shortcuts.append(f'<a data-labels="{labels}" href="./groups/{slug}/" data-numbers="{numbers}" data-group="{esc(group_names)}" data-aliases="{esc(aliases)}">{esc(g["title"])}</a>')
    index=json.dumps(directory,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    intro=f'''<p class="lead">Find local chapters and independent charities by city or cause. Open a map, compare filings or read the {start}–{end} report for each group.</p>
<noscript><p>The maps need JavaScript. Each Read report link opens the figures and individual returns without it.</p></noscript>
<section class="finder panel" hidden aria-label="Find charity groups">
<div class="fields"><label>Group, charity, city or registration number<input type="search" id="find" placeholder="Try Halifax, McGill or SPCA"></label>
<label>Filing province or territory<select id="area"><option value="">Anywhere</option></select></label><button type="button" id="clear">Clear</button></div>
<div class="samples">Try <button type="button">Halifax</button><button type="button">Vancouver</button><button type="button">RASC</button><button type="button">Hospital</button><button type="button">Lighthouse</button><button type="button">Free-Net</button><button type="button">Aviation</button><button type="button">Railway</button><button type="button">Symphony</button><button type="button">Science</button></div>
<div class="result-line"><p id="found" role="status"></p>
<label>Sort groups<select id="sort-groups"><option value="">Default order</option><option value="name">Name · A to Z</option><option value="size">Most local accounts</option></select></label></div>
<a class="go" id="combine" hidden></a><a id="all-charities" hidden>Search the full charity directory →</a>
<p id="limits" hidden>Amounts show {end} revenue. A dash means no single figure. Compare includes each matched account once and skips national offices. Locations use the latest filing address.</p>
</section>
<nav class="links">{link('Explore the map','../#chapter-map')}{link('Choose your own charities','../?build=1#builder')}</nav>
<p class="note">Group figures cover selected accounts and exclude national offices. Transfers between charities can appear twice. All amounts are in Canadian dollars.</p>
<script id="directory" type="application/json">{index}</script><script type="module" src="../finder.mjs?v=3"></script>'''
    folder=dist/'groups/reports'
    folder.mkdir(exist_ok=True)
    (folder/'index.html').write_text(page(paths[2],'Canadian charity groups and chapter finances','Explore Canadian charity networks by local registration. Compare revenue, spending and assets across years with links to CRA returns.','Canadian charity groups',intro+'<div class="cards">'+''.join(cards)+'</div>',manifest['built'],False))
    home=dist/'index.html'
    home.write_text(home.read_text().replace('<!-- group shortcuts -->',''.join(shortcuts)))
    root=ET.Element('urlset',xmlns='http://www.sitemaps.org/schemas/sitemap/0.9')
    for path in paths:
        ET.SubElement(ET.SubElement(root,'url'),'loc').text=ROOT+path
    ET.indent(root)
    ET.ElementTree(root).write(dist/'sitemap.xml',encoding='utf-8',xml_declaration=True)
