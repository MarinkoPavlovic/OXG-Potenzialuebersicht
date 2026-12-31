const exportLeadButton = document.querySelector('#exportLeadDetails');
const exportXmlNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
function leadExportFilename(category, city) {
  const safe = value => String(value).replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim().replace(/[. ]+$/,'');
  return `${safe((category === 'potential' ? 'Potenzialliste' : leadDetailLabels[category]) || 'Leads')} – ${safe(city)}.xlsx`;
}
function exportDateSerial(value) {
  const text=String(value ?? '').trim();
  const german=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  const iso=/^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if(!german&&!iso)return null;
  const year=Number(german?german[3]:iso[1]),month=Number(german?german[2]:iso[2]),day=Number(german?german[1]:iso[3]);
  if(year<1900||year>9999)return null;
  const date=new Date(Date.UTC(year,month-1,day));
  if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null;
  const serial=Math.floor((date.getTime()-Date.UTC(1899,11,30))/86400000);
  return serial>=61?serial:null;
}
function uniqueExportRecords(records) {
  const seen = new Set();
  const addresses = indexPotentialAddresses([...(liveRecords ?? []), ...records]);
  return records.filter((row, index) => {
    const key = potentialObjectKey(row, index, addresses);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function leadExportValues(row, includeNotes = true, category = '') {
  const yesNo = value => value === 'ja' ? 'Ja' : value === 'nein' ? 'Nein' : value || '';
  const clearEt = ['owner','hv','onsite'].includes(category) && !String(row[4] ?? '').trim();
  return [row[2] || 'Nicht zugeordnet',row[9],row[3],row[13],row[1],row[10],row[11],row[12],clearEt?'':yesNo(row[5]),clearEt?'':yesNo(row[6]),clearEt?'':yesNo(row[15]),row[4],row[16],includeNotes ? row[17] : ''];
}
async function createLeadWorkbook(records, includeNotes = true, category = '') {
  if(records.length>1048575) throw Error('Die Liste ist für eine Excel-Datei zu groß.');
  const zip=await JSZip.loadAsync(window.leadExportTemplate,{base64:true});
  const parser=new DOMParser(), serializer=new XMLSerializer();
  const stylesXml=parser.parseFromString(await zip.file('xl/styles.xml').async('string'),'application/xml');
  const cellXfs=stylesXml.getElementsByTagNameNS(exportXmlNs,'cellXfs')[0];
  const dateStyle=cellXfs.children[3].cloneNode(true);
  dateStyle.setAttribute('numFmtId','14');dateStyle.setAttribute('applyNumberFormat','1');
  const dateStyleIndex=cellXfs.children.length;cellXfs.appendChild(dateStyle);cellXfs.setAttribute('count',String(cellXfs.children.length));
  zip.file('xl/styles.xml',serializer.serializeToString(stylesXml));
  const xml=parser.parseFromString(await zip.file('xl/worksheets/sheet1.xml').async('string'),'application/xml');
  if(xml.querySelector('parsererror')) throw Error('Die Excel-Vorlage konnte nicht gelesen werden.');
  const sheetData=xml.getElementsByTagNameNS(exportXmlNs,'sheetData')[0];
  const originalRows=[...sheetData.getElementsByTagNameNS(exportXmlNs,'row')];
  const template=originalRows.find(row=>row.getAttribute('r')==='2');
  if(!template) throw Error('Die Excel-Vorlage enthält keine Musterzeile.');
  const header=originalRows.find(row=>row.getAttribute('r')==='1');
  const headerCells=[...header.getElementsByTagNameNS(exportXmlNs,'c')];
  headerCells.forEach(cell=>{
    const column=String(cell.getAttribute('r')).replace(/\d/g,'');
    if(column==='N'){cell.remove();return;}
    cell.setAttribute('r',String.fromCharCode(column.charCodeAt(0)+1)+'1');
  });
  const advisorHeader=xml.createElementNS(exportXmlNs,'c');
  advisorHeader.setAttribute('r','A1');advisorHeader.setAttribute('s','11');advisorHeader.setAttribute('t','inlineStr');
  const advisorInline=xml.createElementNS(exportXmlNs,'is'),advisorText=xml.createElementNS(exportXmlNs,'t');advisorText.textContent='Berater';advisorInline.appendChild(advisorText);advisorHeader.appendChild(advisorInline);header.insertBefore(advisorHeader,header.firstChild);
  const columns=xml.getElementsByTagNameNS(exportXmlNs,'cols')[0];
  [...columns.getElementsByTagNameNS(exportXmlNs,'col')].forEach(col=>{
    const min=Number(col.getAttribute('min')),max=Number(col.getAttribute('max'));
    if(min>=16384){col.remove();return;}
    col.setAttribute('min',String(min+1));col.setAttribute('max',String(Math.min(16384,max+1)));
  });
  const advisorColumn=xml.createElementNS(exportXmlNs,'col');advisorColumn.setAttribute('min','1');advisorColumn.setAttribute('max','1');advisorColumn.setAttribute('width','24');advisorColumn.setAttribute('style','4');advisorColumn.setAttribute('customWidth','1');columns.insertBefore(advisorColumn,columns.firstChild);
  originalRows.filter(row=>row.getAttribute('r')!=='1').forEach(row=>row.remove());
  records.forEach((record,index)=>{
    const rowNumber=index+2, row=template.cloneNode(true);
    row.setAttribute('r',rowNumber);
    const styles={};
    [...row.getElementsByTagNameNS(exportXmlNs,'c')].forEach(cell=>{const col=(cell.getAttribute('r')||'').replace(/\d/g,'');styles[col]=cell.getAttribute('s');});
    while(row.firstChild)row.removeChild(row.firstChild);
    leadExportValues(record,includeNotes,category).forEach((value,column)=>{
      if(value===null||value===undefined||value==='')return;
      const dateValue = column===12 ? exportDateSerial(value) : null;
      const isDate = dateValue !== null;
      if(column===12){if(isDate)value=dateValue;else if(category!=='potential')return;}
      const name=String.fromCharCode(65+column), cell=xml.createElementNS(exportXmlNs,'c');
      cell.setAttribute('r',name+rowNumber);if(isDate)cell.setAttribute('s',String(dateStyleIndex));else if(styles[column===0?'D':String.fromCharCode(64+column)])cell.setAttribute('s',styles[column===0?'D':String.fromCharCode(64+column)]);
      if((column===2 || isDate) && Number.isFinite(Number(value))){const v=xml.createElementNS(exportXmlNs,'v');v.textContent=String(Number(value));cell.appendChild(v);}
      else {cell.setAttribute('t','inlineStr');const inline=xml.createElementNS(exportXmlNs,'is'),text=xml.createElementNS(exportXmlNs,'t');text.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');text.textContent=String(value);inline.appendChild(text);cell.appendChild(inline);}
      row.appendChild(cell);
    });
    sheetData.appendChild(row);
  });
  const lastRow=Math.max(2,records.length+1);
  const dimension=xml.getElementsByTagNameNS(exportXmlNs,'dimension')[0];if(dimension)dimension.setAttribute('ref',`A1:N${lastRow}`);
  const filter=xml.getElementsByTagNameNS(exportXmlNs,'autoFilter')[0];if(filter)filter.setAttribute('ref',`A1:N${lastRow}`);
  [...xml.getElementsByTagNameNS(exportXmlNs,'conditionalFormatting')].forEach(node=>node.setAttribute('sqref',`A2:N${lastRow}`));
  [...xml.getElementsByTagNameNS(exportXmlNs,'formula')].forEach(node=>{node.textContent=node.textContent.replace(/\$K(?=\d)/g,'$L');});
  [...xml.getElementsByTagNameNS(exportXmlNs,'sortState')].forEach(node=>node.setAttribute('ref',`B2:N${lastRow}`));
  [...xml.getElementsByTagNameNS(exportXmlNs,'sortCondition')].forEach(node=>{const match=/^([A-M])2:[A-M]\d+$/.exec(node.getAttribute('ref')||'');if(match){const col=String.fromCharCode(match[1].charCodeAt(0)+1);node.setAttribute('ref',`${col}2:${col}${lastRow}`);}});
  [...xml.getElementsByTagNameNS(exportXmlNs,'dataValidation')].forEach(node=>node.setAttribute('sqref',`I2:K${lastRow}`));
  [...xml.getElementsByTagNameNS('http://schemas.microsoft.com/office/excel/2006/main','sqref')].forEach(node=>{if(/^K2:K\d+$/.test(node.textContent))node.textContent=`L2:L${lastRow}`;});
  const pane=xml.getElementsByTagNameNS(exportXmlNs,'pane')[0];if(pane)pane.setAttribute('topLeftCell','A2');
  const view=xml.getElementsByTagNameNS(exportXmlNs,'sheetView')[0];if(view)view.setAttribute('topLeftCell','A1');
  zip.file('xl/worksheets/sheet1.xml',serializer.serializeToString(xml));
  const book=parser.parseFromString(await zip.file('xl/workbook.xml').async('string'),'application/xml');
  [...book.getElementsByTagNameNS(exportXmlNs,'definedName')].filter(node=>node.getAttribute('name')==='_xlnm._FilterDatabase').forEach(node=>{node.textContent=`Oktober!$A$1:$N$${lastRow}`;});
  zip.file('xl/workbook.xml',serializer.serializeToString(book));
  return zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',compression:'DEFLATE'});
}
async function saveLeadWorkbook(filename, records, category) {
  let fileHandle=null;
  if(typeof window.showSaveFilePicker==='function') {
    fileHandle=await window.showSaveFilePicker({suggestedName:filename,types:[{description:'Excel-Arbeitsmappe',accept:{'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']}}]});
  }
  const blob=await createLeadWorkbook(records,true,category);
  if(fileHandle){const writable=await fileHandle.createWritable();await writable.write(blob);await writable.close();return;}
  const url=URL.createObjectURL(blob), link=document.createElement('a');
  link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function onsiteExportRecords(records, allRecords, contractIds) {
  return uniqueCityPotentialExportRecords(allRecords, records)
    .filter(row => ['inprogress','unworked'].includes(uniquePotentialCategory(row)) && !existingContractStatuses.has(row[4]) && !hasExistingContract(row,contractIds))
    .sort(compareLeadAddresses);
}
exportLeadButton.addEventListener('click',async()=>{
  if(liveRecords===null || !canExportLeadDetails())return;
  exportLeadButton.disabled=true;
  try {
    const city = citySelect.value;
    const month = monthSelect.value;
    const year = yearSelect.value;
    const scope = city && city !== 'all' ? city
      : month && month !== 'all' ? monthLabel(month)
      : year && year !== 'all' ? year
      : selectedAdvisors.size === 1 ? [...selectedAdvisors][0] : 'Auswahl';
    const filename=leadExportFilename(activeLeadDetail,scope);
    const records=activeLeadDetail==='onsite'
      ? onsiteExportRecords(leadDetailRecords,liveRecords,contractedLeadIds)
      : uniqueExportRecords(leadDetailRecords.filter(row=>!hasExistingContract(row,contractedLeadIds)));
    await saveLeadWorkbook(filename,records,activeLeadDetail);
  } catch(error) { if(error.name!=='AbortError')leadDetailsInfo.textContent=`Excel-Export fehlgeschlagen: ${error.message}`; }
  finally {exportLeadButton.disabled=liveRecords===null || !canExportLeadDetails() || !leadDetailRecords.length;}
});
function potentialExportRecords() {
  return advisorRecords().slice().sort(compareGestattungLeads);
}
function potentialExportFilename() {
  const scope=[];
  if(citySelect.value && citySelect.value!=='all')scope.push(citySelect.value);
  if(advisorStreetSelect.value)scope.push(advisorStreetSelect.value);
  if(monthSelect.value && monthSelect.value!=='all')scope.push(monthLabel(monthSelect.value));
  else if(yearSelect.value && yearSelect.value!=='all')scope.push(yearSelect.value);
  return leadExportFilename('potential',scope.join(' – ') || 'Auswahl');
}
const exportPotentialButton=document.querySelector('#exportPotentialList');
exportPotentialButton.addEventListener('click',async()=>{
  if(liveRecords===null || exportPotentialButton.disabled)return;
  const records=potentialExportRecords();
  if(!records.length)return;
  const status=document.querySelector('#potentialExportStatus');
  const filename=potentialExportFilename();
  exportPotentialButton.disabled=true;
  status.textContent='Excel-Datei wird erstellt …';
  try {
    await saveLeadWorkbook(filename,records,'potential');
    status.textContent=`${number(records.length)} Potenziale exportiert.`;
  } catch(error) { status.textContent=error.name==='AbortError'?'':`Excel-Export fehlgeschlagen: ${error.message}`; }
  finally {exportPotentialButton.disabled=liveRecords===null || !advisorRecords().length;}
});

function cityPotentialExportRecords() {
  return uniqueCityPotentialExportRecords(liveRecords ?? [], cityPotentialRecords()).sort(compareGestattungLeads);
}
function cityPotentialExportFilename() {
  const scope = ['Potenzialausschöpfung'];
  if (citySelect.value && citySelect.value !== 'all') scope.push(citySelect.value);
  if (yearSelect.value && yearSelect.value !== 'all') scope.push(yearSelect.value);
  if (leadTypeSelect.value === 'new') scope.push('Neue Leads');
  if (leadTypeSelect.value === 'old') scope.push('Alte Leads');
  return leadExportFilename('potential', scope.join(' – '));
}
const exportCityPotentialButton = document.querySelector('#exportCityPotentialList');
exportCityPotentialButton.addEventListener('click', async () => {
  if (liveRecords === null || exportCityPotentialButton.disabled) return;
  const records = cityPotentialExportRecords();
  if (!records.length) return;
  const status = document.querySelector('#cityPotentialExportStatus');
  const filename = cityPotentialExportFilename();
  exportCityPotentialButton.disabled = true;
  exportCityPotentialButton.setAttribute('aria-busy', 'true');
  status.textContent = 'Excel-Datei wird erstellt …';
  try {
    await saveLeadWorkbook(filename, records, 'potential');
    status.textContent = number(records.length) + ' Potenziale exportiert.';
  } catch (error) {
    status.textContent = error.name === 'AbortError' ? '' : 'Excel-Export fehlgeschlagen: ' + error.message;
  } finally {
    exportCityPotentialButton.setAttribute('aria-busy', 'false');
    exportCityPotentialButton.disabled = liveRecords === null || !cityPotentialRecords().length;
  }
});
