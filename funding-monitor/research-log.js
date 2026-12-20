(() => {
    'use strict';
    const list = document.getElementById('research-entries');
    const status = document.getElementById('research-status');
    if (!list || !status) return;
    const format = new Intl.DateTimeFormat('en-US', { timeZone:'America/New_York', month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short' });
    const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone:'UTC', month:'short', day:'numeric', year:'numeric' });
    const text = (val) => typeof val === 'string' && val.trim().length > 0;
    const stamp = (val) => text(val) && /(?:Z|[+-]\d\d:\d\d)$/.test(val) && Number.isFinite(Date.parse(val));
    const dateOnly = (val) => text(val) && /^\d{4}-\d{2}-\d{2}$/.test(val) && Number.isFinite(Date.parse(val)) && new Date(val).toISOString().slice(0,10) === val;
    const url = (val) => { try { const u = new URL(val); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch (_) { return null; } };
    const formatDay = (val) => dayFormat.format(new Date(val+'T12:00:00Z'));
    const formatStamp = (val) => format.format(new Date(val));
    const valid = (e) => e && [e.title,e.source,e.summary,e.interpretation].every(text) && url(e.source_url) && dateOnly(e.release_date) && (e.release_time === null || stamp(e.release_time)) && (e.received_at === null || stamp(e.received_at)) && stamp(e.verified_at) && Array.isArray(e.related_sources) && e.related_sources.every(s => s && text(s.title) && url(s.url));
    const add = (parent, tag, value, cls) => { const node = document.createElement(tag); if (cls) node.className = cls; if (value != null) node.textContent = value; parent.append(node); return node; };
    const link = (parent, label, href) => { const a = add(parent,'a',label); a.href = url(href); return a; };
    const section = (parent, label, body, cls) => { const box = add(parent,'div',null,cls); add(box,'p',label,'research-label'); add(box,'p',body); };
    const noteDate = (e) => Date.parse(e.received_at || e.verified_at);
    let prior = null, loading = false;
    function render(data) {
        if (!data || data.schema_version !== 1 || !Array.isArray(data.entries) || !data.entries.every(valid)) throw new Error('Unexpected research log format');
        const entries = [...data.entries].sort((a,b) => noteDate(b)-noteDate(a) || Date.parse(b.verified_at)-Date.parse(a.verified_at) || b.release_date.localeCompare(a.release_date));
        const seen = new Set();
        for (const entry of entries) {
            const key = url(entry.source_url)+'\n'+entry.release_date;
            if (seen.has(key)) throw new Error('Duplicate research entry');
            seen.add(key);
        }
        const fragment = document.createDocumentFragment();
        for (const e of entries) {
            const card = add(fragment,'article',null,'research-entry');
            add(card,'h3',e.title);
            const source = add(card,'p',null,'meta'); link(source,e.source,e.source_url);
            add(card,'p','Published '+(e.release_time ? formatStamp(e.release_time) : formatDay(e.release_date)),'meta');
            if (e.received_at) add(card,'p','Email received '+formatStamp(e.received_at),'meta');
            add(card,'p', (e.received_at ? 'Verified ' : 'Discovered / verified (no email receipt) ')+formatStamp(e.verified_at),'meta');
            section(card,'What the source says',e.summary,'research-summary');
            section(card,'Analyst interpretation',e.interpretation,'research-interpretation');
            if (e.related_sources.length) {
                const extras = add(card,'ul',null,'research-related');
                for (const s of e.related_sources) link(add(extras,'li',null),s.title,s.url);
            }
        }
        if (!entries.length) add(fragment,'p','No research notes published yet.','note');
        list.replaceChildren(fragment);
        prior = data;
        const count = entries.length;
        status.textContent = count+' published '+(count===1?'note':'notes')+' · Last log check '+formatStamp(new Date().toISOString());
    }
    async function reload() {
        if (loading) return;
        loading = true;
        try {
            const response = await fetch('funding-research.json',{ cache:'no-store' });
            if (!response.ok) throw new Error('Research log HTTP '+response.status);
            const data = await response.json();
            if (JSON.stringify(data) !== JSON.stringify(prior)) render(data);
            else {
                const count = data.entries.length;
                status.textContent = count+' published '+(count===1?'note':'notes')+' · Last log check '+formatStamp(new Date().toISOString());
            }
        } catch (_) {
            status.textContent = prior ? 'Research refresh unavailable; showing last successfully loaded notes.' : 'Research log unavailable. Try refreshing the page; live rates are unaffected.';
        } finally { loading = false; }
    }
    reload();
    setInterval(reload,300000);
})();
