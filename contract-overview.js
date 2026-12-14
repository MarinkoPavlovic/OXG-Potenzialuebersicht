(() => {
  'use strict';
  const toggle = document.querySelector('#contractOverviewToggle');
  const toggleLabel = document.querySelector('#contractOverviewLabel');
  const content = document.querySelector('#contractOverviewContent');
  const container = document.querySelector('#contractOverviewRows');
  const empty = document.querySelector('#contractOverviewEmpty');
  let expandedMonth = '';
  const averageFormat = new Intl.NumberFormat('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1});
  const make = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  function latestNoteDate(value) {
    let latest = '';
    const pattern = /(?:\b(\d{4})-(\d{1,2})-(\d{1,2})\b|\b(\d{1,2})[.\/]\s*(\d{1,2})[.\/]\s*(\d{4}|\d{2})(?!\d))/g;
    for (const match of String(value ?? '').matchAll(pattern)) {
      const year = match[1] ? Number(match[1]) : match[6].length === 2 ? 2000 + Number(match[6]) : Number(match[6]);
      const month = Number(match[2] || match[5]), day = Number(match[3] || match[4]);
      const date = new Date(Date.UTC(year, month - 1, day));
      if (year < 1900 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) continue;
      const key = `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
      if (key > latest) latest = key;
    }
    return latest;
  }
  function renderOverview() {
    if (content.hidden) return;
    const groups = new Map();
    for (const row of typeRecords({ignoreYear:true,ignoreMonth:true})) {
      if (row[4] !== 'Vertrag abgeschlossen') continue;
      const date = latestNoteDate(row[17]), month = date.slice(0,7);
      if (!date || (yearSelect.value && yearSelect.value !== 'all' && !month.startsWith(`${yearSelect.value}-`)) || (monthSelect.value && monthSelect.value !== 'all' && month !== monthSelect.value)) continue;
      if (!groups.has(month)) groups.set(month, {count:0, units:0, advisors:new Map()});
      const group = groups.get(month), units = Number(row[3]) || 0, name = String(row[2] ?? '').trim() || 'Nicht zugeordnet';
      group.count++; group.units += units;
      if (!group.advisors.has(name)) group.advisors.set(name, {count:0, units:0});
      const advisor = group.advisors.get(name); advisor.count++; advisor.units += units;
    }
    const months = [...groups].sort((a,b) => a[0].localeCompare(b[0], 'de', {numeric:true}));
    if (!groups.has(expandedMonth)) expandedMonth = '';
    const maximum = Math.max(1, ...months.map(([,group]) => group.count));
    container.replaceChildren(); empty.hidden = months.length > 0;
    for (const [index, [month,group]] of months.entries()) {
      const button = make('button', 'contract-overview-month'); button.type = 'button';
      if (index % 2 === 1) button.classList.add('contract-overview-month-alternate');
      const open = expandedMonth === month;
      button.setAttribute('aria-expanded', String(open));
      const heading = make('span', 'contract-overview-heading');
      const monthAverage = group.count ? averageFormat.format(group.units / group.count) : '–';
      const metrics = make('strong', 'contract-overview-metrics');
      metrics.append(make('span','',number(group.count)),make('span','',`${number(group.units)} WE`),make('span','',`Ø ${monthAverage}`));
      button.setAttribute('aria-label', `${monthLabel(month)}: ${number(group.count)} Gestattungen, ${number(group.units)} Wohneinheiten, Durchschnitt ${monthAverage} WE`);
      const track = make('span', 'contract-overview-track'), fill = make('span', 'contract-overview-fill');
      fill.style.width = `${group.count / maximum * 100}%`; track.append(fill);
      const shortMonthLabel = monthLabel(month).replace(/^(\S{3})\S*/, '$1');
      const monthName = make('span', 'contract-overview-month-name', `${shortMonthLabel} ${open ? '▴' : '▾'}`);
      monthName.title = monthLabel(month);
      heading.append(monthName, track, metrics);
      button.append(heading);
      button.addEventListener('click', () => { expandedMonth = expandedMonth === month ? '' : month; renderOverview(); });
      container.append(button);
      if (open) {
        const detail = make('div', 'contract-overview-detail');
        if (!group.advisors.size) detail.append(make('p', '', 'Keine eingereichten Aufträge in diesem Monat.'));
        else {
          const table = make('table', 'contract-overview-table');
          table.setAttribute('aria-label', `Eingereichte Aufträge nach Berater für ${monthLabel(month)}`);
          const head = make('thead'), headRow = make('tr');
          ['Berater','Gestattungen','WE','Ø WE'].forEach(label => {const th=make('th','',label);th.scope='col';headRow.append(th);}); head.append(headRow); table.append(head);
          const body = make('tbody');
          const advisorMaximum = Math.max(1, ...[...group.advisors.values()].map(advisor => advisor.count));
          [...group.advisors].sort((a,b) => a[0].localeCompare(b[0],'de',{sensitivity:'base',numeric:true})).forEach(([name,values],index) => {
            const tr=make('tr'), th=make('th');th.scope='row';
            const advisorLine=make('span','contract-overview-advisor-line');
            const advisorName=make('span','contract-overview-advisor-name',`${index + 1}. ${name}`);
            advisorName.title=name;
            const advisorTrack=make('span','contract-overview-advisor-track'), advisorFill=make('span','contract-overview-advisor-fill');
            advisorFill.style.width=`${values.count / advisorMaximum * 100}%`;
            advisorTrack.setAttribute('aria-hidden','true'); advisorTrack.append(advisorFill); advisorLine.append(advisorName,advisorTrack); th.append(advisorLine);
            const average = averageFormat.format(values.units / values.count);
            tr.append(th,make('td','',number(values.count)),make('td','',number(values.units)),make('td','',average)); body.append(tr);
          });
          table.append(body); detail.append(table);
        }
        container.append(detail);
      }
    }
  }
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-checked') !== 'true';
    toggle.setAttribute('aria-checked', String(open)); content.hidden = !open;
    toggleLabel.textContent = open ? 'Ausblenden' : 'Anzeigen';
    if (open) renderOverview();
  });
  window.refreshContractOverview = renderOverview;
})();
