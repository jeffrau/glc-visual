import {tex, typeset, el, operatorTex} from '../ui/math.js';
import {tree, seriesName, defaultSeries} from '../io/results.js';
import {rows} from '../series/evaluate.js';
import {thermal_scale} from '../series/thermal-scale.js';
import {display_units,energy_power} from '../series/display.js';
import {preview} from '../series/plot.js';
import {stopAnalysis} from '../series/analysis.js';
import {dispersion, hasDispersion} from './dispersion.js';

const icons = {
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
  save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  arrow:'M4 12h16m-7-7 7 7-7 7', down:'M6 9l6 6 6-6',
  close:'M6 6l12 12M18 6 6 18',
  undo:'M3 9l6-6M3 9l6 6M4 9h10a6 6 0 0 1 0 12H9',
  figure:'M4 6h6m4 0h6M4 12h2m4 0h10M4 18h10m4 0h2M10 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0'
};
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true" class="ico"><path d="'+icons[name]+'"/></svg>';
const expansion = key => ({high_temperature:'High temperature',high_field:'High field',
  ising:'Ising',local_product:'Local product'}[key] || String(key).replaceAll('_',' '));
const controls = root => id=>root.querySelector('[data-result="'+id+'"]');
const same = (a,b)=>a && b && a.variable===b.variable && a.normalization===b.normalization;
const csv = rows=>new Blob([rows.map(row=>row.join(',')).join('\n')+'\n'],{type:'text/csv'});

function seriesLabel(result, key) {
  const stem=key.replace(/_per_(site|cell)$/,'');
  const names=result.thermal_response?.names ?? [result.input.observable?.name];
  const mean=stem.match(/^observable(?:_(\d+))?$/);
  const pair=stem.match(/^susceptibility(?:_(\d+)_(\d+))?$/);
  if (mean || pair) {
    const a=names[(mean||pair)[1]||0], b=pair && names[pair[2]||0];
    const text=mean?'Expectation':'Susceptibility';
    const label=a && (mean || b) ? a+(b&&b!==a?' × '+b:'') : '';
    const math=mean?'\\langle '+operatorTex(a||'Q')+'\\rangle':
      label?'\\chi_{'+operatorTex(a)+(a===b?'':','+operatorTex(b))+'}':'\\chi';
    return {title:label ? text+' · '+label : text,math};
  }
  const structure=stem.match(/^(static_structure|one_particle_weight)_q(\d+)_probe(\d+)$/);
  if (structure) {
    const staticQ=structure[1]==='static_structure', i=+structure[3], q=+structure[2];
    const name=result.input[staticQ?'static_structure':'dynamics']?.probes?.[i]?.name||names[i]||'Q';
    return {title:(staticQ?'Covariance':'Weight')+' · '+name+' · q'+(q+1),
      math:(staticQ?'C':'W')+'_{'+operatorTex(name)+'}(\\mathbf q_{'+(q+1)+'})'};
  }
  const title=seriesName(key);
  const symbols={'Heat Capacity':'C/k_{\\mathrm B}',Entropy:'S/k_{\\mathrm B}',
    'Free Energy':'F',Energy:'E','Log Partition Function':'\\ln Z'};
  return {title:title.slice(0,1)+title.slice(1).toLowerCase(),math:Object.hasOwn(symbols,title)?symbols[title]:null};
}

function historyDialog(api, root, active, compare, onOpen) {
  const dialog=el('dialog','','r-history');
  dialog.setAttribute('aria-label',compare?'Compare calculations':'Calculation history');
  dialog.innerHTML='<div class="row"><h2>'+(compare?'Compare with another calculation':'Calculation history')+'</h2>'+
    '<button class="icon" aria-label="Close">'+icon('close')+'</button></div>'+
    '<div class="run-search"><input type="search" aria-label="Search calculations" placeholder="Search calculations" autofocus>'+
    '<button class="clear-runs">Clear all</button></div>'+
    '<div class="run-confirm" hidden><span></span><button>Cancel</button><button>Delete all</button></div>'+
    '<div class="r-run-list"></div><div class="row"><span role="status">Opening history…</span>'+
    '<button class="small" hidden>'+icon('undo')+'Undo</button></div>';
  const search=dialog.querySelector('input'), list=dialog.querySelector('.r-run-list');
  const status=dialog.querySelector('[role=status]'), undo=dialog.querySelector('button.small');
  const clear=dialog.querySelector('.clear-runs'),confirm=dialog.querySelector('.run-confirm');
  const [cancel,erase]=confirm.querySelectorAll('button');
  clear.hidden=compare;
  function confirming(on) {
    confirm.hidden=!on;
    list.inert=search.disabled=clear.disabled=undo.disabled=on;
    (on?cancel:clear).focus();
  }
  cancel.onclick=()=>confirming(false);
  erase.onclick=async()=>{
    cancel.disabled=erase.disabled=true;
    try {
      await api.clearAll();
      removed=true;dialog.close();
    } catch(e) {
      cancel.disabled=erase.disabled=false;confirming(false);issue(e);
    }
  };
  let removed=false;
  const issue=e=>status.textContent=e.message||String(e);
  root.append(dialog);
  dialog.querySelector('.icon').onclick=()=>dialog.close();
  dialog.onclose=()=>{dialog.remove();if (removed && !dialog.returnValue) onOpen(null);};
  dialog.showModal();
  async function reload() {
    const all=await api.history();
    clear.disabled=!all.length;
    clear.onclick=()=>{
      confirm.querySelector('span').textContent='Permanently delete all '+all.length+
        ' saved calculation'+(all.length===1?'':'s')+' in this browser? Your model draft stays.';
      confirming(true);
    };
    const entries=all.filter(item=>!compare||item.id!==active?.id);
    function show() {
      const query=search.value.trim().toLowerCase();
      list.replaceChildren();
      for (const item of entries) {
        const {run,ref,updated}=item;
        const plan=run?.expansion;
        const details=plan?[expansion(plan.kind),'Order '+plan.order]:['Imported result'];
        const model=run?.studio?.model ?? run?.modelSnapshot;
        if (model?.sites) details.push(model.sites.length===1?'1 site':model.sites.length+' sites');
        const measures=(run?.measurements||[]).map(m=>m.name||m.kind.replaceAll('_',' '));
        const title=model?.name || item.name || ref.name;
        const version=[run?.version && 'GLC '+run.version,run?.revision?.slice(0,10)].filter(Boolean);
        const contents=[title,...details,...measures,...version,run?.revision,JSON.stringify(run?.modelSnapshot?.parameters)];
        if (!contents.join(' ').toLowerCase().includes(query)) continue;
        const row=el('div','','run-row');
        const open=el('button','','open-run');
        const when=el('span','','run-when');
        if (item.id===active?.id) {
          open.setAttribute('aria-current','true');
          when.append(el('b','Current'));
        }
        when.append(el('time',new Date(updated).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})));
        const size=ref.bytes>=1048576?ref.bytes/1048576:ref.bytes/1024;
        details.push(size.toLocaleString(undefined,{maximumFractionDigits:1})+(ref.bytes>=1048576?' MiB':' KiB'));
        if (run?.version) details.push('GLC '+run.version);
        const name=el('span','','run-line');
        name.append(el('strong',title));
        open.append(name,when,el('span',details.join(' · '),'run-settings'));
        if (measures.length) open.append(el('span',measures.join(' · '),'run-route'));
        open.onclick=async()=>{
          open.disabled=true;
          try {
            if (compare) await onOpen(item.id);
            dialog.close('open');
            if (!compare) await onOpen(item.id);
          } catch(e) {issue(e);}
          finally {open.disabled=false;}
        };
        row.append(open);
        if (!compare) {
          const remove=el('button','','icon run-delete');
          remove.innerHTML=icon('trash');
          remove.title='Delete '+title;
          remove.setAttribute('aria-label',remove.title);
          remove.onclick=async()=>{
            remove.disabled=true;
            try {
              const undoRemoval=await api.remove(item.id);
              if (item.id===active?.id) removed=true;
              undo.hidden=false;
              undo.onclick=async()=>{
                undo.disabled=true;
                try {
                  await undoRemoval();
                  if (item.id===active?.id) removed=false;
                  undo.hidden=true;await reload();
                } catch(e){issue(e);}
                finally {undo.disabled=false;}
              };
              await reload();
            } catch(e){issue(e);remove.disabled=false;}
          };
          row.append(remove);
        }
        list.append(row);
      }
      const n=list.childElementCount;
      status.textContent=n+' calculation'+(n===1?'':'s')+(query?' found':' in this browser');
      if (!n) list.append(el('p',query?'No matches.':compare?
        'Open another result or run a second calculation to compare.':'No completed calculations yet.','hint'));
    }
    search.oninput=show;
    show();
  }
  reload().catch(issue);
}

function diagnostics(entry, box) {
  const {data,run}=entry, facts=el('div','','r-facts');
  const peak=data.enumeration?.inventory_peak_bytes;
  const cap=data.input.limits?.max_clusters;
  const fields=[['Version','GLC '+data.software_version],['Revision',run?.revision?.slice(0,10)],
    ['Algorithm',data.algorithm],['Static response',data.static_calculation?.algorithm],
    ['Static solves',data.static_calculation?.finite_solves?.toLocaleString()],
    ['Clusters',data.cluster_count?.toLocaleString()],
    ['Cluster limit',cap!=null?cap.toLocaleString():peak!=null?'Automatic':null],
    ['Estimated peak inventory',peak==null?null:peak<1024?peak+' B':
      peak<2**20?(peak/1024).toFixed(1)+' KiB':(peak/2**20).toFixed(1)+' MiB'],
    ['Arithmetic',data.arithmetic || 'floating'],['Decimal digits',data.arithmetic_decimal_digits],
    ['Time',Number.isFinite(run?.seconds)?+run.seconds.toPrecision(4)+' s':null]];
  for (const [name,value] of fields) if (value!=null) {
    const node=el('span',name+' ');
    node.append(el('b',value));facts.append(node);
  }
  box.append(facts);
  const remaining=Object.create(null);
  for (const [key,value] of Object.entries(data)) {
    if (key==='series') continue;
    if (value && typeof value==='object') {
      const detail=el('details');
      detail.append(el('summary',seriesName(key)));
      detail.ontoggle=()=>{
        if (detail.open && detail.childElementCount===1) detail.append(el('pre',JSON.stringify(value,null,2)));
      };
      box.append(detail);
    } else remaining[key]=value;
  }
  const extra=el('details');
  extra.append(el('summary','Solver details'),el('pre',JSON.stringify(remaining,null,2)));
  box.append(extra);
}

function heading(api, entry, root, compare, history, choose) {
  const $=controls(root);
  root.innerHTML='<div class="r-heading"><div class="r-overview"><div class="r-name"><h2 data-result="title"></h2>'+
    '<span class="muted" data-result="expansion"></span></div><div class="r-subtitle">'+
    '<span data-result="info"></span><details data-result="details"><summary>Run details '+icon('down')+'</summary></details></div></div>'+
    '<div class="r-actions"><button data-result="history">'+icon('history')+'History</button>'+
    '<button data-result="compare">Compare</button><button data-result="export" aria-haspopup="true">'+icon('save')+'Export '+icon('down')+'</button>'+
    '<button class="primary" data-result="edit">Edit calculation '+icon('arrow')+'</button></div></div>'+
    '<div class="r-diagnostics" data-result="diagnostics" hidden></div>'+
    '<div class="file-menu r-export" popover="auto" data-result="downloads"></div>';
  const {data,run,record}=entry;
  $('title').textContent=data.model||entry.name;
  $('expansion').textContent=expansion(data.backend);
  const n=data.sites_per_cell ?? data.input.model?.sites?.length;
  $('info').textContent=['Order '+data.computed_order,n && n+(n===1?' site':' sites'),
    'GLC '+data.software_version].filter(Boolean).join(' · ');
  $('details').ontoggle=()=>{
    const box=$('diagnostics');
    box.hidden=!$('details').open;
    if (!box.hidden && !box.childElementCount) diagnostics(entry,box);
  };
  $('history').onclick=()=>history(false);
  $('compare').onclick=()=>history(true);
  $('edit').hidden=!run||(!run.studio && run.expansion.kind==='local_product');
  $('edit').onclick=()=>choose(()=>api.loadInputs(entry));
  if (compare) {
    $('history').hidden=true;
    $('edit').hidden=false;
    $('edit').textContent='Open '+compare;
    $('edit').onclick=()=>choose(()=>api.open(entry.id));
    $('compare').hidden=compare==='A';
    $('compare').textContent='Change B';
  }
  const menu=$('downloads');
  function item(label,action,format) {
    const button=el('button',label);
    if (format) button.dataset.result='save-'+format;
    if (action) button.onclick=()=>choose(action);
    button.addEventListener('click',()=>menu.hidePopover());
    menu.append(button);return button;
  }
  const formats=el('div','','r-export-formats');
  for (const f of ['SVG','PDF','PNG','TIFF']) formats.append(item(f,null,f));
  menu.append(formats);
  item('Plot in Python',null,'script');
  item('Weight coefficients (.csv)',null,'weights').hidden=true;
  const name=(data.model||entry.name)+'.json';
  item('GLC result (.json)',()=>api.download(name,record.text));
  if (record.sitesText) item('Site map (.sites.json)',()=>api.download(name+'.sites.json',record.sitesText));
  item('Project (.glcproj)',()=>api.exportProject(entry));
  if (run?.studio) item('Model and plan',()=>api.exportInputs(entry));
  if (run) item('Calculation in Python',()=>api.python(entry));
  $('export').onclick=()=>{
    if (menu.matches(':popover-open')) return menu.hidePopover();
    const rect=$('export').getBoundingClientRect();
    menu.showPopover();
    menu.style.left=Math.max(4,Math.min(innerWidth-menu.offsetWidth-4,rect.right-menu.offsetWidth))+'px';
    menu.style.top=Math.max(4,Math.min(innerHeight-menu.offsetHeight-4,rect.bottom+4))+'px';
  };
}

const figureSettings=String.raw`<div class="r-options" data-result="options" hidden>
  <div><label>Page <select data-result="preset">
    <option value="journal-single">Single column</option><option value="journal-double">Double column</option>
    <option value="slide">Slide</option><option value="screen">Screen</option></select></label>
    <select data-result="dpi" aria-label="Raster resolution"><option value="300">300 dpi</option><option value="600">600 dpi</option></select>
    <small data-result="dimensions"></small>
    <label><input type="checkbox" data-result="grid"> Grid</label>
    <label><input type="checkbox" data-result="key"> Legend</label>
    <select data-result="corner" aria-label="Legend position"><option value="auto">Auto</option><option value="left">Left</option><option value="right">Right</option></select>
  </div>
  <div><label data-result="normalization">Normalization <select data-result="per"><option value="site">Per site</option><option value="cell">Per cell</option></select></label>
    <label>Palette <select data-result="palette">
    <option value="reds">Red to black</option><option value="contrast">High contrast</option><option value="accessible">Okabe–Ito</option>
    <option value="blues">Blues</option><option value="ink">Graphite</option></select></label>
    <div data-result="curve-colors"></div></div>
  <div><label>Horizontal <input type="text" data-result="x" maxlength="160"></label>
    <label>Vertical <input type="text" data-result="y" maxlength="160"></label>
    <label>Annotation <input type="text" data-result="note" maxlength="160" placeholder="Optional"></label>
    <small>Use dollar signs around math.</small></div>
  <div><label>Compare with data <input type="file" accept=".csv,.tsv,.txt" data-result="points"></label>
    <small>CSV with <span data-tex="x,y"></span> and optional <span data-tex="\Delta y"></span> or <span data-tex="\Delta x,\Delta y"></span>.</small>
    <small data-result="point-summary"></small><button class="small" data-result="clear-data" hidden>Remove data</button></div>
</div>`;

const chartHost='<div class="r-frame"><div class="r-y-range" data-result="vertical" hidden>'+
  '<input type="text" data-result="y-max" aria-label="Y maximum" autocomplete="off">'+
  '<input type="text" data-result="y-min" aria-label="Y minimum" autocomplete="off">'+
  '<button class="small" data-result="fit-y" title="Fit the vertical range" aria-label="Reset vertical range" hidden>'+icon('undo')+'Auto</button></div>'+
  '<div class="chart" aria-label="Plot. Right-click for Back, Zoom out or Reset. Drag a box to zoom, Shift or middle-drag to pan, click to move marker, double-click to reset. Drag and pinch on touchscreens."></div></div>';
const chartHeader='<div class="r-tools"><select data-result="series" aria-label="Series"></select>';
const graph=chartHeader+
  '<div class="switch" data-result="axis-select" role="group" aria-label="Horizontal variable"></div><select data-result="variable" hidden></select>'+
  '<div class="r-legend" data-result="legend"></div>'+
  '<button data-result="reset" title="Reset both axes">'+icon('undo')+'Reset</button>'+
  '<button data-result="figure" aria-expanded="false">'+icon('figure')+'Figure</button></div>'+
  figureSettings+chartHost+
  '<div class="r-under"><div><div class="r-interval" role="group" aria-label="Horizontal range">'+
  '<span data-result="axis-unit"></span><input type="text" data-result="from" aria-label="X minimum" autocomplete="off">'+
  ' to <input type="text" data-result="to" aria-label="X maximum" autocomplete="off"></div>'+
  '<label><input type="checkbox" data-result="evaluate"> Evaluate</label>'+
  '<label data-result="at">at <input type="text" autocomplete="off" data-result="point"></label></div>'+
  '<output data-result="values"></output></div>';

const numbers='<section class="r-box r-coeff"><div class="row"><h2>Coefficients</h2>'+
  '<div class="inline"><span class="muted" data-result="known"></span>'+
  '<button class="small" data-result="csv">'+icon('save')+'CSV</button></div></div>'+
  '<div class="r-scroll"><div class="hint" data-result="free-note" hidden>First power <span data-tex="\\beta^{-1}"></span>. '+
  'Curve orders and fits use <span data-tex="\\ln Z"></span>.</div>'+
  '<table><thead><tr><th data-tex="n"></th><th data-tex="a_n"></th><th data-tex="a_n/a_{n-1}"></th><th>Sign</th></tr></thead>'+
  '<tbody data-result="coefficient-body"></tbody></table>'+
  '<div class="r-copy"><button class="small" data-result="python">Copy Python list</button>'+
  '<button class="small" data-result="tex">Copy LaTeX table</button><small data-result="copied" role="status"></small></div></div></section>';
const approximants='<section class="r-box r-pade"><div class="row"><h2>Approximants</h2>'+
  '<div class="inline"><select data-result="method" aria-label="Approximant"><option value="pade">Padé</option><option value="dlog">Dlog-Padé</option></select>'+
  '<label>Max degree <input type="number" data-result="degree" min="1" max="12" required></label>'+
  '<button data-result="fit-download" class="small" aria-label="Save approximant table" title="Save table">'+icon('save')+'</button></div></div>'+
  '<div class="r-scroll"><div class="r-fits"><small role="status" data-result="fit-status"></small>'+
  '<button class="small" data-result="all-fits">All eligible</button><button class="small" data-result="clear-fits">Partial sums</button></div>'+
  '<div class="r-table"><table aria-label="Padé table" data-result="fits"></table></div>'+
  '<p class="hint">Choose a value to plot a fit. Select a rejection to inspect the reason. Struck values are ineligible.</p>'+
  '<p class="hint" data-result="spread"></p></div><div role="status" data-result="reason"></div></section>';

function coefficients($, series, name, api) {
  const values=rows(series);
  $('free-note').hidden=!series.logSource;
  $('known').textContent='Order '+series.known_order;
  const body=$('coefficient-body');
  for (const row of values) {
    const tr=body.insertRow();
    for (const value of row) {
      const cell=tr.insertCell();
      if (value==='—') cell.textContent=value;
      else tex(String(value).replace(/e\+?(-?\d+)/i,'\\times10^{$1}').replace(/^(-?\d+)\/(\d+)$/,'\\frac{$1}{$2}'),cell);
    }
  }
  $('csv').onclick=()=>api.download(name+'.csv',csv([['n','coefficient','ratio','sign'],...values]));
  async function copy(value) {
    try {await navigator.clipboard.writeText(value);$('copied').textContent='Copied';}
    catch(e) {api.error(e.message);}
  }
  $('python').onclick=()=>copy('['+series.tokens.map(v=>v.includes('/')?"Fraction('"+v+"')":v).join(', ')+']');
  $('tex').onclick=()=>copy(['\\begin{tabular}{rr}','$n$ & $a_n$ \\\\',
    ...values.map(([power,v])=>power+' & $'+v+'$ \\\\'),'\\end{tabular}'].join('\n'));
}

function viewer(api,entry,host,letter,history,choose,onChange,onMove) {
  const {record,data}=entry;
  const project={figures:entry.project.figures};
  host.className='r-view'+(letter?' r-pair':'');
  host.innerHTML='<section class="r-box r-main"><div class="r-head"></div><div class="r-top"></div></section><div class="r-bottom"></div>';
  const top=host.querySelector('.r-top'),bottom=host.querySelector('.r-bottom');
  const $=controls(host);
  heading(api,entry,host.querySelector('.r-head'),letter,history,choose);
  if (letter) $('title').prepend(el('span',letter,'r-letter'));
  const bands=hasDispersion(entry);
  const scale=data.input.expansion?.kind==='high_temperature'?thermal_scale(data):1;
  const hiddenWeight=key=>bands&&data.dynamics&&/^one_particle_weight_q\d+_probe\d+/.test(key);
  const last=project.figures.findLast(f=>f.result===record.id && !hiddenWeight(f.series) && Object.hasOwn(data.series,f.series))?.series;
  const preferred=entry.run?.studio?.plan?.initial_series;
  const first=preferred&&Object.hasOwn(data.series,preferred)?preferred:defaultSeries(data);
  let active, selected=last || (bands?'@dispersion':first);
  const notice=e=>api.error(e.message||String(e));
  function show(name) {
    active?.destroy();
    selected=name;
    const spectrum=bands && name==='@dispersion';
    const series=data.series[name];
    const per=name.endsWith('_per_cell') ? 'cell' : 'site';
    top.innerHTML=spectrum ? chartHeader+'</div>'+chartHost : graph;
    bottom.innerHTML=spectrum?'':numbers+approximants;
    typeset(host);
    const select=$('series');
    if (bands) select.add(new Option(data.dynamics?'One-particle spectrum':'Dispersion','@dispersion'));
    const groups=tree(data,per);
    for (const [label,keys] of groups) {
      const group=el('optgroup');group.label=label;
      for (const key of keys) {
        if (hiddenWeight(key)) continue;
        const option=new Option(seriesLabel(data,key).title,key);
        option.title=key;group.append(option);
      }
      if (group.childElementCount) select.append(group);
    }
    select.value=name;
    select.onchange=()=>onChange(select.value);
    $('save-script').hidden=spectrum;
    $('save-weights').hidden=true;
    for (const f of ['SVG','PDF','PNG','TIFF']) $('save-'+f).disabled=false;
    const chart=top.querySelector('.chart');
    if (spectrum) {
      active=dispersion({$,chart,entry,api,top,bottom,notice});
      return;
    }
    const description=seriesLabel(data,name);
    const badge=el('small','','r-quantity');
    if (description.math) badge.append(tex(description.math), ' · ');
    badge.append(el('span','','r-plot-mode'));
    badge.lastChild.dataset.result='plot';
    $('known').before(badge);
    const alternate=name.replace(/_per_(site|cell)$/,per==='site'?'_per_cell':'_per_site');
    $('normalization').hidden=alternate===name||!Object.hasOwn(data.series,alternate);
    $('per').value=per;
    $('per').onchange=()=>onChange(alternate);
    if (/_per_(site|cell)$/.test(name)) badge.append(' · per '+per);
    coefficients($,series,name,api);
    if (entry.run?.studio && Units.energy!=='meV') $('known').append(' · meV basis');
    function options(show) {
      $('figure').setAttribute('aria-expanded',show);
      $('options').hidden=!show;
    }
    $('figure').onclick=()=>options($('options').hidden);
    active=preview(series,{$,chart,...description,display:display_units(entry.run?.studio?Units:null),scale,
      power:energy_power(name,entry.run?.measurements),result:record.id,name,record,project,
      download:api.download,notice, link:onMove,
      save:spec=>{
        project.figures=[...project.figures.filter(f=>f.id!==spec.id),spec];
        if (!letter) choose(()=>api.saveFigure(entry,spec));
      },
      edit(field) {options(true);$(field).select();$(field).focus();}
    });
  }
  return {
    data,entry,show,
    get name(){return selected;},
    refresh_units(){
      if (!entry.run?.studio) return;
      if (active.refresh_units) active.refresh_units();
      else show(selected);
    },
    get position(){return active?.position;},
    move(...args){active?.move?.(...args);},
    destroy(){active?.destroy();}
  };
}

export function createResults(api) {
  const root=document.getElementById('results-space');
  let generation=0, views=[];
  function dispose() {
    views.forEach(v=>v.destroy());views=[];
    root.replaceChildren();root.classList.remove('r-comparing','r-empty');
  }
  function leave() {generation++;dispose();stopAnalysis();}
  async function choose(action) {
    try {await action();}
    catch(e) {api.error(e.message||String(e));}
  }
  function display(first,second=null,series) {
    dispose();
    const compare=!!second;
    const entries=compare?[first,second]:[first];
    root.classList.toggle('r-comparing',compare);
    let linked=false, status;
    function history(comparing) {
      historyDialog(api,root,first,comparing,async id=>{
        if (!id) return render();
        if (!comparing) return api.open(id);
        const seq=generation, item=await api.get(id);
        if (!item) throw new Error('This calculation is unavailable.');
        if (seq===generation) display(first,item,views[0].name);
      });
    }
    if (!first) {
      root.classList.add('r-empty');
      root.innerHTML='<section class="r-box"><h1>Results</h1><p>Run a calculation or open a GLC result or project.</p>'+
        '<div class="inline"><button data-result="history">'+icon('history')+'History</button>'+
        '<button data-result="import">Open</button><button class="primary" data-result="plan">Plan calculation '+icon('arrow')+'</button></div></section>';
      const $=controls(root);
      $('history').onclick=()=>history(false);
      $('import').onclick=()=>api.importFile();
      $('plan').onclick=()=>api.go('calculation');
      return;
    }
    if (compare) {
      const bar=el('div','','r-box r-comparison');
      const done=el('button','Done','primary');
      done.onclick=()=>display(first,null,views[0].name);
      status=el('span','','muted');
      bar.append(el('h2','Compare calculations'),status,done);
      root.append(bar);
    }
    function select(i,name) {
      linked=false;
      if (views[i].name!==name || !views[i].position) views[i].show(name);
      if (!compare) return;
      const a=views[i],b=views[1-i],s=a.data.series[name];
      const match=b.data.series[name];
      if (same(s,match) && b.name!==name) b.show(name);
      const sameUnits=!!a.entry.run?.studio===!!b.entry.run?.studio;
      linked=!!(a.position && b.position && same(s,b.data.series[b.name]) &&
        s.logSource===b.data.series[b.name].logSource &&
        sameUnits);
      status.textContent=linked?'Linked horizontal range and marker':
        sameUnits?'Independent axes':'Independent axes · Check the energy units of the imported result';
      if (linked) b.move(...a.position);
    }
    views=entries.map((entry,i)=>{
      const host=el('div');root.append(host);
      const link=(...args)=>{if (linked) views[1-i].move(...args);};
      return viewer(api,entry,host,compare?(i?'B':'A'):'',history,choose,name=>select(i,name),link);
    });
    if (compare) views[1].show(views[1].name);
    select(0,series||views[0].name);
    root.scrollTop=0;
  }
  async function render() {
    const seq=++generation;
    const entry=await api.current();
    if (seq===generation) display(entry);
  }
  function refresh_units() {
    for (const view of views) view.refresh_units();
    if (views.length===2 && views[0].position && views[1].position &&
        same(views[0].data.series[views[0].name],views[1].data.series[views[1].name]) &&
        !!views[0].entry.run?.studio===!!views[1].entry.run?.studio) views[1].move(...views[0].position);
  }
  return {render,leave,refresh_units};
}
