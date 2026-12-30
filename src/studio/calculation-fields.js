// Use the same controls and DOM patcher as the model editor. Keep names
// and other editable strings out of HTML and out of TeX source.
export const esc=value=>String(value).replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[c]);
export const math=source=>globalThis.tex(source);
export const row=(label,value)=>'<div class="field"><span>'+label+'</span>'+value+'</div>';
export const hint=text=>'<p class="hint">'+text+'</p>';
export const section=(title,body,actions='')=>
  '<section class="block"><div class="row"><h2>'+title+'</h2>'+actions+'</div>'+body+'</section>';
export const count=(n,thing)=>n+' '+thing+(n===1?'':'s');
export const eq=(source,extra='')=>'<div class="calc-equation '+extra+'">'+math(source)+'</div>';
export const basis=s=>s.label||s.name||s.id;

export function controls() {
  const events=[];
  function bind(callback) {
    return ' data-calc="'+(events.push(callback)-1)+'"';
  }
  function button(html,action,cls='',label='',extra='') {
    const title=label?' aria-label="'+esc(label)+'" title="'+esc(label)+'"':'';
    return '<button type="button" class="'+cls+'"'+title+bind(action)+' '+extra+'>'+html+'</button>';
  }
  function tool(key,label,action,disabled=false) {
    return button(icon(key),action,'icon',label,disabled?'disabled':'');
  }
  function select(label,entries,value,change) {
    return '<select aria-label="'+esc(label)+'"'+bind(el=>change(el.value))+'>'+
      entries.map(([id,name,disabled])=>'<option value="'+esc(id)+'"'+(String(value)===String(id)?' selected':'')+
        (disabled?' disabled':'')+'>'+esc(name)+'</option>').join('')+'</select>';
  }
  function text(label,value,change) {
    return '<input type="text" autocomplete="off" aria-label="'+esc(label)+'" value="'+esc(value)+'"'+
      bind(el=>change(el.value.trim()))+'>';
  }
  function check(html,checked,change,label='') {
    return '<label class="calc-check"><input type="checkbox"'+(checked?' checked':'')+
      (label?' aria-label="'+esc(label)+'"':'')+bind(el=>change(el.checked))+'>'+html+'</label>';
  }
  function num(label,value,change,options={}) {
    const {min,max,integer=false,optional=false}=options;
    const display=value==null?'':Model.format(value);
    const placeholder=optional?' placeholder="'+esc(options.placeholder??'Default')+'"':'';
    return '<input type="text" class="num" autocomplete="off" spellcheck="false" aria-label="'+esc(label)+
      '" value="'+esc(display)+'" title="'+esc(value??label)+'"'+placeholder+(integer?' inputmode="numeric"':'')+bind(el=>{
        if (optional&&!el.value.trim()) return change(null);
        const v=Model.readNumber(el.value);
        if (!Number.isFinite(v)||(integer&&!Number.isSafeInteger(v))||v<min||v>max) {
          const range=min!=null&&max!=null?' from '+min+' to '+max:min!=null?' ≥ '+min:'';
          throw Error(label+' requires '+(integer?'an integer':'a number')+range+'.');
        }
        return change(v);
      })+'>';
  }
  return {events,button,tool,select,text,check,num};
}
