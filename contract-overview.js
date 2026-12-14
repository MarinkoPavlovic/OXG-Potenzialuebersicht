(() => {
  'use strict';
  const toggle = document.querySelector('#contractOverviewToggle');
  const panel = document.querySelector('#contractOverview');
  const container = document.querySelector('#contractOverviewRows');
  const empty = document.querySelector('#contractOverviewEmpty');
  let expandedMonth = '';
  const make = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  function renderOverview() {
    if (panel.hidden) return;
    const groups = new Map();
    for (const row of typeRecords()) {
      const month = String(row[0] ?? '').trim();
      if (!month) continue;
      if (!groups.has(month)) groups.set(month, {count:0, units:0, advisors:new Map()});
      if (row[4] !== 'Vertrag abgeschlossen') continue;
      const group = groups.get(month), units = Number(row[3]) || 0, name = String(row[2] ?? '').trim() || 'Nicht zugeordnet';
      group.count++; group.units += units;
      if (!group.advisors.has(name)) group.advisors.set(name, {count:0, units:0});
      const advisor = group.advisors.get(name); advisor.count++; advisor.units += units;
    }
    const months = [...groups].sort((a,b) => a[0].localeCompare(b[0], 'de', {numeric:true}));
    if (!groups.has(expandedMonth)) expandedMonth = '';
    const maximum = Math.max(1, ...months.map(([,group]) => group.count));
    container.replaceChildren(); empty.hidden = months.length > 0;
    for (const [month,group] of months) {
      const button = make('button', 'contract-overview-month'); button.type = 'button';
      const open = expandedMonth === month;
      button.setAttribute('aria-expanded', String(open));
      const heading = make('span', 'contract-overview-heading');
      heading.append(make('span', '', `${monthLabel(month)} ${open ? '▴' : '▾'}`), make('strong', '', `${number(group.count)} (${number(group.units)} WE)`));
      const track = make('span', 'contract-overview-track'), fill = make('span', 'contract-overview-fill');
      fill.style.width = `${group.count / maximum * 100}%`; track.append(fill); button.append(heading,track);
      button.addEventListener('click', () => { expandedMonth = expandedMonth === month ? '' : month; renderOverview(); });
      container.append(button);
      if (open) {
        const detail = make('div', 'contract-overview-detail');
        if (!group.advisors.size) detail.append(make('p', '', 'Keine Gestattungen in diesem Monat.'));
        else {
          const table = make('table', 'contract-overview-table');
          table.setAttribute('aria-label', `Gestattungen nach Berater für ${monthLabel(month)}`);
          const head = make('thead'), headRow = make('tr');
          ['Berater','Gestattungen','WE'].forEach(label => {const th=make('th','',label);th.scope='col';headRow.append(th);}); head.append(headRow); table.append(head);
          const body = make('tbody');
          [...group.advisors].sort((a,b) => a[0].localeCompare(b[0],'de',{sensitivity:'base',numeric:true})).forEach(([name,values]) => {
            const tr=make('tr'), th=make('th','',name);th.scope='row';
            tr.append(th,make('td','',number(values.count)),make('td','',number(values.units))); body.append(tr);
          });
          table.append(body); detail.append(table);
        }
        container.append(detail);
      }
    }
  }
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-checked') !== 'true';
    toggle.setAttribute('aria-checked', String(open)); panel.hidden = !open;
    if (open) renderOverview();
  });
  window.refreshContractOverview = renderOverview;
})();
