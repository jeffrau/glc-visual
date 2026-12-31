// Adapted from Swim Studio's symmetry editor checks. See studio/LICENSE.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from './serve.mjs';

async function symmetry_editor(browser,url) {
  const page=await browser.newPage({hasTouch:true,viewport:{width:1280,height:880}});
  const errors=[];
  page.on('pageerror',error=>{console.error(error);errors.push(error.message);});
  page.setDefaultTimeout(9000);
  const act=k=>page.locator('[data-act="'+k+'"]').first().click();
  const example=async id=>{await page.click('#examples');await page.click('#models-tab');await page.click('[data-example="'+id+'"]');};
  const state=()=>page.evaluate(()=>JSON.stringify(model));
  const matrix=page.locator('#bond-matrix input');
  const apply=()=>page.click('#bond-editor .primary');
  const press=key=>page.keyboard.press(key);
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+' vs '+b);
  const anchored=async()=>{
    const picker=page.locator('#group-picker:popover-open');
    await picker.waitFor();
    const box=await picker.boundingBox(),trigger=await page.locator('.group-trigger').boundingBox();
    const {width,height}=page.viewportSize();
    assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height);
    assert.ok(box.x<=trigger.x+1&&box.x+box.width>=trigger.x+trigger.width-1);
    assert.ok(Math.min(Math.abs(box.y-trigger.y-trigger.height-4),
      Math.abs(trigger.y-box.y-box.height-4))<=1);
    assert.equal(await page.locator(':modal').count(),0);
    return box.y>trigger.y;
  };
  try {
    await page.goto(url);
    await example('yb');
    assert.ok(await page.locator('#title .katex').first().evaluate(el=>getComputedStyle(el).fontWeight==='700'));
    assert.equal(await page.locator('.vector:has([data-set$=".field.0"])>b').evaluate(el=>getComputedStyle(el).color===getComputedStyle(el.parentElement).color),true);
    const original=await state();
    await act('pick_group');assert.ok(await anchored());
    await act('pick_group');assert.ok(await page.isHidden('#group-picker'));
    await page.press('.group-trigger','ArrowDown');
    assert.ok(await page.evaluate(()=>document.activeElement.id==='group-search'));
    await page.click('.cell-choice>span');
    assert.ok(await page.isHidden('#group-picker'));
    assert.equal(await state(),original);
    await act('pick_group');
    await page.selectOption('#group-system','Cubic');
    await page.selectOption('#group-point','m-3m');
    assert.equal(await page.locator('#group-list button:visible').count(),10);
    await page.fill('#group-search','Fd3̅m');
    assert.equal(await page.locator('#group-list button:visible').getAttribute('data-number'),'227');
    await press('Enter');assert.equal(await state(),original);
    await act('pick_group');await page.fill('#group-search','P 2₁/c');
    await press('ArrowDown');await press('Enter');
    assert.equal(JSON.parse(await state()).symmetry.number,14);
    await act('undo');assert.equal(await state(),original);

    await act('tab:exchanges');await page.selectOption('[data-set=inspected]','1');
    await act('edit_tensor');assert.equal(await matrix.count(),9);
    assert.equal(await page.locator('#panel #bond-editor #bond-matrix>*').count(),9);
    assert.equal(await page.locator(':modal,[data-act="edit_tensor"],[aria-label="Exchange tensor"]').count(),0);
    assert.ok(await page.isDisabled('[data-set=inspected]'));
    await matrix.first().fill('123');await page.click('#bond-cancel');
    assert.equal(await state(),original);assert.ok(await page.isEnabled('[data-set=inspected]'));
    assert.ok(await page.isVisible('[aria-label="Exchange tensor"]'));
    await act('edit_tensor');
    // A resize between selecting a cell and typing must preserve the selection.
    await matrix.nth(1).evaluate(async el=>{
      el.focus();el.select();
      const grid=el.closest('#bond-matrix');
      grid.style.width='85%';
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      grid.style.removeProperty('width');
    });
    await page.keyboard.insertText('1/');await matrix.nth(2).focus();
    await page.evaluate(()=>render());
    assert.equal(await matrix.nth(1).inputValue(),'1/');
    assert.equal(await page.innerText('#bond-status'),'');
    await apply();assert.equal(await matrix.nth(1).getAttribute('aria-invalid'),'true');
    await matrix.nth(1).fill('1/20');await apply();
    assert.match(await page.innerText('#bond-status'),/Maximum deviation/);
    assert.equal(await page.locator('#bond-matrix [aria-invalid=true]').count(),4);
    assert.equal(await state(),original);
    await page.click('#bond-project');assert.equal(await state(),original);
    await press('Escape');assert.equal(await state(),original);
    assert.ok(await page.isHidden('#bond-editor'));
    await act('edit_tensor');await matrix.nth(1).fill('1/20');await page.click('#bond-project');await apply();
    const changed=JSON.parse(await state()),previous=JSON.parse(original);
    const x=previous.groups[0].links[1].J[0][1];
    close(changed.groups[0].links[1].J[0][1],(3*x+.05)/4);
    assert.ok(changed.groups[0].links.every((l,i)=>JSON.stringify(l.J)!==JSON.stringify(previous.groups[0].links[i].J)));
    await act('undo');assert.equal(await state(),original);
    await act('exchange_axes:local');await act('exchange_form:spherical');
    await page.selectOption('[data-set=inspected]','1');await act('edit_tensor');
    assert.match(await page.innerText('#bond-caption'),/Local Cartesian/);
    await matrix.nth(2).fill('sqrt(4)/5');await matrix.nth(6).fill('2/5');await apply();
    assert.ok(await page.isHidden('#bond-editor'));
    const local=await page.evaluate(()=>{
      const {J,a,b}=model.groups[0].links[1];
      return Coordinates.transform(Coordinates.spin(model,a),J,Coordinates.spin(model,b));
    });
    close(local[0][2],.4);close(local[2][0],.4);
    await act('undo');assert.equal(await state(),original);
    await act('exchange_axes:global');
    await page.click('#units-button');await page.selectOption('#units-form [name=energy]','μeV');
    await page.click('#apply-units');
    await act('addGroup');await page.click('details.add-bond summary');await act('edit_tensor');
    assert.ok(await page.isDisabled('[data-act=commitGroup]'));
    await press('Escape');
    assert.ok(await page.isEnabled('[data-act=commitGroup]'));
    await act('edit_tensor');
    assert.match(await page.innerText('#bond-caption'),/μeV/);
    for (let i=0;i<9;++i) await matrix.nth(i).fill(i%4===0?'250':'0');
    await apply();assert.equal(await state(),original);
    await act('commitGroup');
    const added=JSON.parse(await state()).groups.at(-1).J;
    for (let i=0;i<9;++i) close(added.flat()[i],i%4===0 ? .25 : 0);
    await act('undo');assert.equal(await state(),original);

    await example('square_af');await act('tab:lattice');
    await page.setViewportSize({width:320,height:745});await act('pick_group');
    await anchored();
    await page.selectOption('#group-system','Hexagonal');await page.selectOption('#group-point','-3m');
    assert.equal(await page.locator('#group-list button:visible').count(),2);
    assert.ok(await page.locator('#group-picker').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await page.tap('#group-list [data-number="71"]');assert.equal(JSON.parse(await state()).symmetry.number,71);
    await example('k2ircl6');await act('tab:exchanges');
    await page.selectOption('[data-set=inspected]','19');await act('edit_tensor');
    assert.ok(await page.locator('.bond-buttons').evaluate(el=>el.scrollWidth<=el.clientWidth));
    const before=await state();
    assert.match(await page.innerText('#bond-caption'),/μeV/);
    assert.ok(await matrix.evaluateAll(inputs=>inputs.every(el=>el.scrollWidth<=el.clientWidth)));
    await matrix.first().evaluate(el=>{
      const clipboard=new DataTransfer();
      clipboard.setData('text/plain','1/2 0 0\n0 1/2 0\n0 0 1/2');
      // Firefox discards the supplied DataTransfer in a synthetic ClipboardEvent.
      const event=new Event('paste',{bubbles:true,cancelable:true});
      Object.defineProperty(event,'clipboardData',{value:clipboard});
      el.dispatchEvent(event);
    });
    assert.equal(await matrix.last().inputValue(),'1/2');
    assert.equal(await state(),before);await apply();
    for (const link of JSON.parse(await state()).groups[0].links)
      for (let i=0;i<9;++i) close(link.J.flat()[i],i%4===0 ? .0005 : 0);
    await act('undo');assert.equal(await state(),before);
    assert.deepEqual(errors,[]);
    console.log('Group filters, batch tensor entry, preview, orbit updates, undo, units and mobile selection passed.');
  } finally {await page.close();}
}

async function inline_editor(browser,url) {
  const page=await browser.newPage({viewport:{width:1280,height:880}});
  const errors=[];
  page.on('pageerror',error=>{console.error(error);errors.push(error.message);});
  page.setDefaultTimeout(10000);
  const act=k=>page.locator('[data-act="'+k+'"]').first().click();
  const field=k=>page.locator('[data-set="'+k+'"]').first();
  const enter=async(k,v)=>{await field(k).fill(v);await field(k).press('Enter');};
  const state=()=>page.evaluate(()=>JSON.stringify(model));
  const original=async()=>JSON.parse(await state());
  const choose=async id=>{await page.click('#examples');await page.click('#models-tab');await page.click('[data-example='+id+']');};
  try {
    await page.goto(url);
    await page.waitForSelector('[data-act=calculate]');
    // The choice belongs to Sites in both explicit and symmetry projects.
    await act('tab:sites');
    const trigger=field('ion'),picker=page.locator('#ion-picker:popover-open');
    const shell=k=>picker.locator('[data-shell="'+k+'"]');
    const symbol=k=>picker.locator('[data-symbol="'+k+'"]');
    const charge=k=>picker.locator('[data-ion="'+k+'"]');
    const search=page.locator('#ion-search');
    const before=await page.evaluate(()=>JSON.stringify(model));
    await trigger.click();
    assert.equal(await picker.locator('[data-symbol]').count(),30);
    assert.equal(await page.locator(':modal').count(),0);
    await shell('3d').click();await symbol('Fe').click();
    assert.deepEqual(await picker.locator('[data-ion]').evaluateAll(bs=>bs.map(b=>b.dataset.ion)),
      ['fe0','fe1+','fe2+','fe3+','fe4+']);
    assert.equal(await page.evaluate(()=>JSON.stringify(model)),before);
    await shell('5f').click();
    assert.match(await page.innerText('#ion-status'),/No 5f form factors/);
    assert.equal(await picker.locator('[data-ion]').count(),0);
    await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>JSON.stringify(model)),before);
    await trigger.press('ArrowDown');
    await search.fill('Ce³⁺');await search.press('Enter');
    assert.equal(await page.evaluate(()=>model.ion),'ce3+');
    await trigger.click();await page.click('#ion-clear');
    assert.equal(await trigger.getAttribute('value'),'');
    await act('undo');assert.equal(await trigger.getAttribute('value'),'ce3+');
    await act('undo');
    assert.equal(await page.evaluate(()=>JSON.stringify(model)),before);

    for (const width of [320,390]) {
      await page.setViewportSize({width,height:740});
      await trigger.click();
      const rect=await picker.boundingBox();
      assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width&&rect.y+rect.height<=740);
      assert.ok(await picker.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await shell('4f').click();await symbol('Ce').click();await charge('ce3+').click();
      assert.equal((await original()).ion,'ce3+');
      await trigger.click();await page.click('#ion-clear');
    }
    await page.setViewportSize({width:1280,height:880});
    await act('tab:lattice');
    await act('addSite');
    assert.equal(await field('draft.site.order.0').count(),0);
    await act('close_add');
    await act('reference:ising');
    const initial=await state();
    await act('addSite');
    assert.equal(await state(),initial);
    assert.ok(await page.isVisible('#add-pane [data-act=commit_site]'));
    assert.equal(await page.locator('#panel .site-row[data-site]').count(),2);
    await page.uncheck('#add-preview');
    assert.equal(await page.evaluate(()=>draft.show),false);
    await enter('draft.coords.0','0');
    assert.ok(await page.isDisabled('[data-act=commit_site]'));
    await enter('draft.coords.0','1/4');
    await page.check('#add-preview');
    await enter('draft.site.name','X');
    await enter('draft.site.order.0','1');
    assert.equal(await state(),initial);
    await act('commit_site');
    const added=(await original()).sites.at(-1);
    assert.equal(added.name,'X');assert.equal(added.position[0],.25);
    assert.ok(added.order[0]>0);
    assert.ok(Math.abs(Math.hypot(...added.order)-1)<1e-12);
    await act('undo');assert.equal(await state(),initial);
    await act('addSite');await act('close_add');assert.equal(await state(),initial);
    await act('addGroup');await page.uncheck('#add-preview');
    await act('tab:sites');assert.ok(await page.isHidden('#add-pane'));
    assert.equal(await state(),initial);
    await act('tab:lattice');assert.equal(await page.locator('[data-boundary]').count(),0);
    await act('supercell');
    assert.equal(await field('draft.repeat.0').inputValue(),'1');
    await page.check('[data-boundary="0"]');await page.check('[data-boundary="1"]');
    assert.ok(await page.isDisabled('[data-act=applySupercell]'));
    await page.uncheck('[data-boundary="1"]');await act('applySupercell');
    const opened=await original();
    assert.equal(opened.sites.length,2);assert.deepEqual(opened.cell.open,[true,false]);
    await act('undo');assert.equal(await state(),initial);
    await choose('yb');await act('pick_group');await page.fill('#group-search','225');
    await page.press('#group-search','Enter');
    assert.equal((await original()).sites.length,0);
    await act('pick_group');await page.click('#group-list [data-number="227"]');
    await page.setViewportSize({width:320,height:745});
    const clear=await state();
    await act('addSite');await field('draft.letter').selectOption('c');
    assert.equal(await page.locator('#add-pane .generated-sites .list').count(),4);
    assert.ok(await page.locator('#add-pane').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.equal(await state(),clear);
    await act('commitOrbit');assert.equal((await original()).sites.length,4);
    await act('addGroup');await enter('draft.values.1','1/3');
    await page.click('details.add-bond summary');
    assert.ok(await page.locator('#add-pane').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await act('commitGroup');
    assert.equal((await original()).symmetry.terms[0].values[1],1/3);
    assert.deepEqual(errors,[]);
    console.log('Ion search, preview, cancel, boundaries and mobile Wyckoff additions passed.');
  } finally {await page.close();}
}

async function spin_preview(browser,url) {
  const page=await browser.newPage({viewport:{width:1160,height:840}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const act=k=>page.click('[data-act="'+k+'"]');
  const enter=async (key,value)=>{
    const input=page.locator('[data-set="'+key+'"]');
    await input.fill(value);
    await input.press('Enter');
  };
  const orders=()=>page.evaluate(()=>draft.preview.sites.map(s=>s.order));
  const inspector=page.locator('.spin-inspector');
  try {
    await page.goto(url);
    await page.click('#examples');
    await page.click('#lattices-tab');
    await page.click('[data-model=chain]');
    await act('reference:ising');
    await act('supercell');
    await act('cellMethod:vector');
    const [first,second]=await orders();
    assert.equal(first[2],1);
    assert.ok(first.every((v,i)=>v===-second[i]));
    assert.equal(await inspector.count(),0);
    await enter('draft.vector.0','1/3');
    await inspector.waitFor();
    assert.equal(await page.evaluate(()=>draft.plane),'ZX');
    assert.ok(Math.abs((await orders())[1][0]-Math.sqrt(.75))<1e-12);
    await act('inspect_spin:1');
    assert.equal(await page.evaluate(()=>draft.inspected),2);
    await page.evaluate(()=>pick({n:{i:0,t:[0,0,0]}}));
    assert.equal(await page.evaluate(()=>draft.inspected),0);
    await act('spin_plane:XY');
    assert.match(await inspector.textContent(),/parallel/);
    await act('spin_plane:YZ');
    assert.ok((await orders())[1][1]<0);
    await act('spin_plane:ZX');
    await act('spin_plane:custom');
    await enter('draft.axis.1','0');
    assert.ok(await page.isDisabled('[data-act=applySupercell]'));
    await enter('draft.axis.1','-1');
    const spins=await orders();
    assert.ok(spins[1][0]<0);
    assert.equal(await page.evaluate(()=>model.sites.length),1);
    await act('spin_plane:XY');
    await act('spin_plane:custom');
    assert.deepEqual(await orders(),spins);
    await act('applySupercell');
    assert.deepEqual(await page.evaluate(()=>model.sites.map(s=>s.order)),spins);
    await page.setViewportSize({width:360,height:740});
    await page.press('#sheet-handle','End');
    await act('editSupercell');
    assert.equal(await page.locator('main aside').getAttribute('data-height'),'half');
    assert.equal(await inspector.count(),0);
    await act('reseed:seed');
    await inspector.scrollIntoViewIfNeeded();
    assert.ok(await inspector.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.deepEqual(await orders(),spins);
    await act('cancelSupercell');
    const original=await page.evaluate(()=>structuredClone(model));
    for(const [key,version,message] of [['spiral',4,/explicit magnetic cell/],['dipolar',3,/Ewald/]]) {
      const data={version,model:{...original,[key]:{enabled:true,q:[1/3,0,0],axis:[0,1,0]}}};
      await page.locator('#file').setInputFiles({name:'model.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
      await page.waitForFunction(text=>document.getElementById('status-message').textContent.includes(text),message.source);
      assert.deepEqual(await page.evaluate(()=>model),original);
    }
    assert.deepEqual(errors,[]);
    console.log('Spin planes, inspection, custom normals, mobile editing and Swim import guards passed.');
  } finally {await page.close();}
}

const {url,server}=await serve();
try {
  for (const name of process.argv.length>2?process.argv.slice(2):['chromium']) {
    const browser=await ({chromium,firefox,webkit})[name].launch();
    try {
      console.log(name,browser.version());
      await spin_preview(browser,url);
      await inline_editor(browser,url);
      await symmetry_editor(browser,url);
    } finally {await browser.close();}
  }
} finally {server.close();}
