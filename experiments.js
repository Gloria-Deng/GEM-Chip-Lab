(() => {
  const lessons = new Map();
  const esc = value => Bench.html(value);
  function register(ids, model) {
    for (const id of ids.split(' ')) lessons.set(id, model);
  }
  function button(label, patch, pressed, disabled = false) {
    return '<button type="button" class="btn" data-trial="' + esc(JSON.stringify(patch)) + '"' +
      (pressed == null ? '' : ' aria-pressed="' + pressed + '"') + (disabled ? ' disabled' : '') + '>' + esc(label) + '</button>';
  }
  function options(label, key, value, items) {
    return '<div class="trial-options" role="group" aria-label="' + esc(label) + '"><span>' + esc(label) + '</span>' +
      items.map(item => {
        const [v, name] = Array.isArray(item) ? item : [item, item];
        return button(name, {[key]:v}, v === value);
      }).join('') + '</div>';
  }
  function bits(label, key, value, names) {
    return '<div class="trial-options" role="group" aria-label="' + esc(label) + '"><span>' + esc(label) + '</span>' + names.map((name, i) => {
      const mask = 1 << (names.length - i - 1), on = Number(!!(value & mask));
      return '<button type="button" class="trial-bit" data-switch="' + i + '" data-word="' + esc(key) + '" data-value="' + value +
        '" data-mask="' + mask + '" aria-label="' + esc(label + ' ' + name) + '" aria-pressed="' + !!on + '"><span>' + esc(name) +
        '</span>' + DragParts.switchThumb() + '<b>' + on + '</b></button>';
    }).join('') + '</div>';
  }
  function readings(pairs) {
    return '<dl class="trial-readings">' + pairs.map(([k,v]) => {
      const value=v?.lamp?'<span class="trial-lamp'+(v.on?' lit':'')+'" aria-hidden="true"></span>'+(v.on?'亮 · 1':'灭 · 0'):esc(v);
      return '<div><dt>'+esc(k)+'</dt><dd>'+value+'</dd></div>';
    }).join('') + '</dl>';
  }
  function panel(title, controls, result) {
    return {title, controls, result};
  }
  function steps(key, n, max, label = '下一步') {
    return '<div class="trial-options">' + button('上一步', {[key]:n-1}, null, n <= 0) +
      button(label, {[key]:n+1}, null, n >= max) + '<span>进度 ' + n + ' / ' + max + '</span></div>';
  }
  const binary = (n, width) => n.toString(2).padStart(width,'0');
  const light = v => ({lamp:true,on:!!v});

  register('read-lamps binary-sum-split', (s,l) => {
    const sum = l.id === 'binary-sum-split', v = s.word ?? (sum ? 0 : 2), a = v >> 1, b = v & 1;
    return panel(sum ? '拨两个输入，看进位' : '拨两盏灯，读它们的记法',
      bits('开关','word',v,sum ? ['A','B'] : ['左灯','右灯']),
      readings(sum ? [['A + B',a+' + '+b+' = '+(a+b)],['低位 Sum', light(a^b)],['进位 Cout', light(a&b)]] :
        [['左灯',light(a)],['右灯',light(b)],['从左到右',binary(v,2)]]));
  });
  register('negative-card twos-complement', (s,l) => {
    const v = s.word ?? (l.id === 'negative-card' ? 8 : 13);
    const weights = [-8,4,2,1], sum = v >= 8 ? v-16 : v;
    return panel('翻动四个开关，观察带符号的数',bits('位权','word',v,weights),
      readings([['四位记法',binary(v,4)],['亮卡相加',weights.filter((_,i)=>v & (8>>i)).join(' + ') || '0'],['数值',sum]]));
  });
  function clock(s,l) {
    const four = l.id === 'four-bit-register', flip = l.columns?.includes('T');
    const enabled = four || l.columns?.includes('EN');
    const input = s.input ?? (four ? 3 : l.rows?.[0][0] ?? 0);
    const en = s.en ?? (l.rows?.[0][1] ?? 1), q = s.q ?? (l.initial ?? 0), count = s.count ?? 0;
    const next = flip ? q ^ input : en ? input : q, format = v => four ? binary(v,4) : light(v);
    const controls = bits(flip ? '翻转输入' : '待写入','input',input,four ? ['8','4','2','1'] : [flip?'T':'D']) +
      (enabled ? bits('允许写入','en',en,['EN']) : '') +
      button('给一个时钟脉冲',{q:next, count:count+1, last:q, sampled:input, allowed:en});
    const record = !count ? '还没走第一拍' : (flip?'T = ':'D = ') + (four?binary(s.sampled,4):s.sampled) +
      (enabled?'，EN = '+s.allowed:'') + '，Q 从 '+s.last+' 变为 '+q;
    return panel(s.row?'试算表中第 '+s.row+' 拍 · 给一个时钟脉冲，看 Q':'先改输入，再让时钟走一拍',controls,readings([[s.row?'本次试算走过的拍数':'已走拍数',count],['当前 Q',format(q)],['最近一次上升沿',record]]));
  }
  register('wait-for-clock four-bit-register',clock);
  register('find-instruction-at-pc',(s) => {
    const pc=s.pc??1, lines=['把 2 写进 R1','把 5 写进 R1','让 R1 加 1'];
    return panel('改变取指地址',options('PC 指向地址','pc',pc,[0,1,2]),readings([['读到的指令',lines[pc]]]));
  });
  register('program-counter',s=>{
    const r=s.r??2;
    return panel('改变比较的两个数',options('R2 的值（R0 = 5）','r',r,[2,5,7]),
      readings([['比较',r+' '+(r===5?'=':'≠')+' 5'],['执行路径',r===5?'顺序执行':'跳转'],['下一条 PC',r===5?5:1]]));
  });
  register('execute-one-li first-program',(s,l)=>{
    const single=l.id==='execute-one-li', n=s.step??0, start=single?1:0;
    const lines=single?['li r2, 9']:['li r1, 3','li r2, 4','add r2, r1, r2'];
    let r1=0,r2=single?4:0;
    for(const line of lines.slice(0,n)){
      if(line.startsWith('li r1'))r1=Number(line.split(', ')[1]);
      else if(line.startsWith('li r2'))r2=Number(line.split(', ')[1]);
      else r2=r1+r2;
    }
    return panel('逐条执行，观察寄存器',steps('step',n,lines.length,'执行下一条'),
      readings([['PC',start+n],['下一条指令',lines[n]??'已执行完'],['R1',r1],['R2',r2]]));
  });

  function model(l) {return lessons.get(l.id) || (l.type==='wave' ? clock : null);}
  function body(l,s) {
    const {title,controls,result}=model(l)(s,l);
    return '<div class="trial-head"><h3>'+esc(title)+'</h3><button type="button" class="trial-reset" data-reset>恢复初始状态</button></div>'+
      '<div class="trial-controls">'+controls+'</div><div class="trial-result" aria-live="polite">'+result+'</div>';
  }
  function render(l,d) {
    return model(l)?'<section class="trial" aria-label="动手实验">'+body(l,d.trial??{})+'</section>':'';
  }
  function mount(bench,l,d) {
    const host=bench.querySelector('.trial');
    if(!host)return;
    let state=d.trial??{};
    function switches(){
      DragParts.bindSwitches(host,(_i,value,b)=>{
        const mask=Number(b.dataset.mask), word=Number(b.dataset.value);
        update({...state,[b.dataset.word]:value?word|mask:word&~mask},b);
      });
    }
    function update(next,b){
      const label=b.getAttribute('aria-label')??b.textContent;
      state=next;
      window.saveDraftOnly({trial:state},{keepResult:true});
      host.innerHTML=body(l,state);
      switches();
      [...host.querySelectorAll('button')].find(el=>!el.disabled&&(el.getAttribute('aria-label')??el.textContent)===label)?.focus({preventScroll:true});
    }
    host.addEventListener('click',e=>{
      const b=e.target.closest('[data-trial],[data-reset]');
      if(b)update(b.hasAttribute('data-reset')?{}:{...state,...JSON.parse(b.dataset.trial)},b);
    });
    switches();
  }
  window.Experiments={register,options,button,bits,readings,panel,steps,binary,render,mount};
})();
