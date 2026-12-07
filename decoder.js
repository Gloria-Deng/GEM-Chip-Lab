(() => {
  const matches=l=>l.id==='decoder';
  const guided=(l,d)=>matches(l)&&d.decoderMode!=='free';
  const page=d=>d.walk?.page??0;
  const hasBoardHint=(l,d)=>guided(l,d)&&page(d)>0&&page(d)<5;
  const binary=n=>n.toString(2).padStart(2,'0');
  const switches=n=>[n>>1,n&1];
  const number=([a,b])=>2*a+b;
  const order=[1,3,2,0];
  const titles=['先认灯号','接回上一关的 1 号灯','两个都开，亮 3 号灯','换成 B 关，亮 2 号灯','两个都关，亮 0 号灯','合起来试四盏灯'];
  const goals=['保持 A 关着，打开 B，找到 1 号灯。','只让 1 号灯在 A 关、B 开时亮。','只让 3 号灯在两个开关都打开时亮。','只让 2 号灯在 A 开、B 关时亮。','只让 0 号灯在两个开关都关着时亮。','试拨 A 和 B，检查每种拨法是否只亮一盏灯。'];
  const reasons=[
    '上一关的灯只认“A 关、B 开”。现在给它起名叫 Y1，也就是 1 号灯。接法和上一关一样。',
    '3 号灯认的是“A 开、B 开”。两个开关开着时本来就是 1，所以 A 和 B 都可以直接接进与门。A 已经接好。',
    '1 号灯要 A 关，所以 A 先经过非门。这次 2 号灯要 B 关，换成让 B 先经过非门。A 仍然直接接。',
    '0 号灯要 A 和 B 都关。A 关时，上方非门输出 1；B 关时，下方非门输出 1。把这两个结果分别送进与门。'
  ];
  function branch(which,walk={}){
    const lamp=order[which], [a,b]=switches(lamp), nodes=[];
    const negate=(source,y)=>{
      const id='G'+(nodes.length+1);
      nodes.push({id,gate:'NOT',pins:[source],position:{x:.15,y}});
      return id;
    };
    const paths=[a?'A':negate('A',.125), b?'B':negate('B',.875)];
    const and='G'+(nodes.length+1);
    const initialPins=paths.map((source,i)=>source===['A','B'][i]?source:'');
    if(lamp===3)initialPins[1]='';
    nodes.push({id:and,gate:'AND',pins:initialPins,position:{x:nodes.length ? .85 : .5,y:.5}});
    const lesson={id:'decoder-lamp-'+lamp,type:'circuit',inputs:['A','B'],outputs:['Y'+lamp],gates:['AND','NOT'],
      expected:[0,1,2,3].map(i=>String(Number(i===lamp)))};
    const draft={nodes,outputs:[and],input:[a,b],...walk.branches?.[lamp]};
    return {lamp,lesson,draft,paths,and,which};
  }
  function correct({lesson,draft}){
    return Logic.truth(lesson,draft).every((v,i)=>v===lesson.expected[i]);
  }
  function hint(part){
    const {lamp,draft,paths,and}=part;
    if(correct(part)){
      const lit=number(draft.input)===lamp;
      const need=switches(lamp),i=lit?0:draft.input[0]!==need[0]?0:1;
      return {kind:'test',title:'这盏灯接好了',action:(lit?'现在 Y'+lamp+' 亮着。':'现在 Y'+lamp+' 灭着。')+
        '点一下 '+['A','B'][i]+'，看看灯怎样变。试完就按「下一步」。',switchIndex:i,
        reason:'Y'+lamp+' 只认 '+binary(lamp)+'，另外三种拨法都该灭。'};
    }
    const byId=new Map(draft.nodes.map(n=>[n.id,n]));
    function wire(source,sink,pin,old){
      const dest=sink?sink+' 左侧的入口 '+(pin+1):'灯 Y'+lamp+' 左侧的圆点';
      let why='与门合并了两个条件。把它的输出送到灯，两个条件同时成立时灯才亮。';
      if(sink&&sink!==and)why='先让非门读到 '+source+'。这样 '+source+' 关着时，非门的另一边会输出 1。';
      if(sink===and){
        const origin=byId.get(source);
        why=origin?'这个入口要判断“'+origin.pins[0]+' 关着”。开关关着时本来是 0，经过 '+source+' 后才会给与门送来 1。':
          '这个入口要判断“'+source+' 开着”。开着就是 1，所以可以直接用开关的输出。';
      }
      return {kind:'wire',from:'s:'+source,to:sink?'g:'+sink+':'+pin:'y:0',title:'从 '+source+' 拖一根线到 '+dest,
        action:'按住 '+source+' 右侧的金色圆点，到'+dest+'再松手。'+(old?'这会换下来自 '+old+' 的线。':''),
        reason:why};
    }
    for(const [i,src] of paths.entries()){
      if(src==='A'||src==='B')continue;
      const expected=['A','B'][i], old=byId.get(src).pins[0];
      if(old!==expected)return wire(expected,src,0,old);
    }
    const pins=byId.get(and).pins;
    // 与门的两个入口可以互换。保留学员已经接对的那一路。
    const fit=signals=>signals.reduce((n,src,i)=>n+Number(src===pins[i]),0);
    const reversed=[...paths].reverse(), required=fit(reversed)>fit(paths)?reversed:paths;
    const k=required.findIndex((s,i)=>s!==pins[i]);
    return k>=0?wire(required[k],and,k,pins[k]):wire(and,null,0,draft.outputs[0]);
  }
  function combined(walk){
    const nodes=[],outputs=[],inverters=new Map();
    for(let i=0;i<order.length;i++){
      const part=branch(i,walk),local=new Map(),copies=[];
      for(const node of part.draft.nodes){
        const input=node.pins[0],shared=node.gate==='NOT'&&['A','B'].includes(input);
        if(shared&&inverters.has(input)){local.set(node.id,inverters.get(input));continue;}
        const id='G'+(nodes.length+1);
        const position=shared?{x:.12,y:input==='A'?.24:.76}:{x:.82,y:.03+part.lamp*.31};
        const copy={id,gate:node.gate,pins:[],position};
        local.set(node.id,id);nodes.push(copy);copies.push([node,copy]);
        if(shared)inverters.set(input,id);
      }
      const resolve=id=>local.get(id)??id;
      for(const [node,copy] of copies)copy.pins=node.pins.map(resolve);
      outputs[part.lamp]=resolve(part.draft.outputs[0]);
    }
    return {nodes,outputs,input:walk?.final??[0,0]};
  }
  function switchboard(l,walk,final){
    const input=(final?walk.final:walk.intro)??[0,0], lamp=number(input), word=input.join('');
    const values=final?Logic.simulate(l,combined(walk),input).result:[0,1,2,3].map(i=>Number(i===lamp));
    const buttons=input.map((v,i)=>'<button type="button" class="trial-bit" data-switch="'+i+'" aria-label="开关 '+['A','B'][i]+'" aria-pressed="'+!!v+'">'+
      ['A','B'][i]+DragParts.switchThumb()+'<b>'+v+'</b></button>').join('');
    const lights=values.map((v,i)=>'<span class="decoder-light'+(v===1?' on':'')+'"><i></i>'+i+' 号灯<small>'+(v==null?'待接齐':v?'亮':'灭')+'</small></span>').join('');
    const text=final?'这四盏灯用的是你刚接好的四条线路。分别点 A 和 B，看亮灯能不能从一个号码移到另一个号码。':
      !walk.tried?(input[0]?'先点一下 A，把它拨回 0。然后让 B 停在 1，看看哪盏灯亮。':'先让 A 保持在 0，只点一下 B，看亮灯从几号移到几号。'):
      '刚才的 01 就是“A 关、B 开”，和上一关完全一样。可以再试其他拨法，也可以按「下一步」。';
    const lit=values.flatMap((v,i)=>v===1?[i+' 号灯']:[]);
    return '<p class="decoder-action">'+text+'</p><div class="decoder-demo"><div class="decoder-face"><div class="decoder-bank"><h4>输入开关</h4><div class="decoder-inputs">'+buttons+'</div></div>'+
      '<div class="decoder-bank"><h4>输出指示灯</h4><div class="decoder-lights">'+lights+'</div></div></div></div><p class="decoder-reading" role="status">A '+(input[0]?'开':'关')+'、B '+(input[1]?'开':'关')+
      '，从左到右记作 <b>'+word+'</b>。现在'+(lit.length?'亮的是 <b>'+lit.join('、')+'</b>':'没有灯亮')+'。</p>';
  }
  function render(l,d){
    const walk=d.walk??{},p=page(d),free=!guided(l,d);
    const modeButton='<button type="button" class="decoder-mode" data-decoder-mode>'+(free?'回到分步练习':'自由接线')+'</button>';
    if(free)return '<div class="decoder-head"><strong>自由接线</strong>'+modeButton+'</div>'+Wiring.circuit(l,d);
    const head='<div class="decoder-head"><div><small>第 '+(p+1)+' / '+titles.length+' 步</small><progress class="decoder-progress" aria-hidden="true" max="'+titles.length+'" value="'+(p+1)+'"></progress><h3>'+titles[p]+'</h3></div>'+
      '<div class="decoder-nav">'+(p?'<button type="button" class="decoder-mode" data-decoder-back>上一步</button>':'')+modeButton+'</div></div>';
    if(p===0||p===5)return head+switchboard(l,walk,p===5);
    const part=branch(p-1,walk);
    return head+'<p class="decoder-action">'+reasons[p-1]+'</p>'+Wiring.circuit(part.lesson,part.draft,{guideStep:hint(part)});
  }
  function mount(l,d,showHint){
    const bench=document.getElementById('bench'),walk=d.walk??{},p=page(d),free=!guided(l,d);
    document.querySelector('.brief b').textContent=free?'过关目标':'这一步';
    document.querySelector('.brief p').textContent=free?'四种拨法各点亮一盏对应的灯。':goals[p];
    const teach=document.querySelector('.teach');
    teach.hidden=!free;
    if(free)teach.textContent='这里可以自由摆放元件。需要一次只看一盏灯时，选「回到分步练习」。';
    const save=patch=>window.setLabDraft({walk:{...walk,...patch}});
    bench.querySelector('[data-decoder-mode]').onclick=()=>{
      const patch={decoderMode:free?'guided':'free'};
      if(!free&&p===5&&!d.nodes?.length&&!d.outputs?.some(Boolean))Object.assign(patch,combined(walk));
      window.setLabDraft(patch);
    };
    const back=bench.querySelector('[data-decoder-back]');
    if(back)back.onclick=()=>save({page:p-1});
    if(free){Wiring.mount(l,d);return;}
    if(p>0&&p<5){
      const part=branch(p-1,walk);
      Wiring.mount(part.lesson,part.draft,{guideStep:hint(part),save:patch=>{
        save({branches:{...walk.branches,[part.lamp]:{...part.draft,...patch}}});
      }});
      Wiring.showPairHint(showHint);return;
    }
    Wiring.unmount();
    const name=p===0?'intro':'final';
    DragParts.bindSwitches(bench,(i,value)=>{
      const input=[...(walk[name]??[0,0])];input[i]=value;
      save({[name]:input,...(p===0&&number(input)===1?{tried:true}:{})});
      document.querySelector('#bench [data-switch="'+i+'"]')?.focus({preventScroll:true});
    });
  }
  function check(l,d){
    const p=page(d),walk=d.walk??{};
    if(p===0)return {ok:!!walk.tried,message:'把 A 关到 0、B 拨到 1，看看哪盏灯亮。'};
    if(p===5){
      const values=Logic.truth(l,combined(walk));
      const i=values.findIndex((v,i)=>v!==l.expected[i]);
      return {ok:i<0,message:i<0?'00、01、10、11 都已试过。每种拨法都只点亮了对应号码的灯。':'请回看 '+i+' 号灯的接线。'};
    }
    const part=branch(p-1,walk);
    return {ok:correct(part),message:hint(part).action};
  }
  window.Decoder={matches,guided,hasBoardHint,page,render,mount,check};
})();
