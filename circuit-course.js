(() => {
  const names = {NOT:'非门', AND:'与门', OR:'或门', XOR:'异或门'};
  // 同一张图用于摆放起始元件、指出下一根线和整理画布。G1、G2 等按行编号。
  const gate = (type, pins, x, y, why) => ({type, pins, position:{x,y}, why});
  const plans = {
    'wire-one-lamp': {gates:[], outputs:['A']},
    inverter: {gates:[gate('NOT',['A'],.5,.5,'A 开时要让灯灭，先让非门把 A 的值反过来。')],outputs:['G1']},
    'both-switches': {gates:[gate('AND',['A','B'],.5,.5,'与门要同时读两个开关，只有两个都开才输出 1。')],outputs:['G1']},
    'either-switch': {gates:[gate('OR',['A','B'],.5,.5,'或门读两个开关，只要有一个开着就输出 1。')],outputs:['G1']},
    'different-inputs': {gates:[gate('XOR',['A','B'],.5,.5,'异或门比较两个开关。一个开、一个关时才输出 1。')],outputs:['G1']},
    decoder: {gates:[
      gate('NOT',['A'],.14,.11,'做出“A 关着”的信号，给 0 号灯和 1 号灯共用。'),
      gate('NOT',['B'],.14,.91,'做出“B 关着”的信号，给 0 号灯和 2 号灯共用。'),
      gate('AND',['G1','G2'],.80,.13,'0 号灯只认 00，两路开关都要先经过非门。'),
      gate('AND',['G1','B'],.80,.38,'1 号灯只认 01，A 关、B 开。'),
      gate('AND',['A','G2'],.80,.62,'2 号灯只认 10，A 开、B 关。'),
      gate('AND',['A','B'],.80,.87,'3 号灯只认 11，两个开关都开。')
    ],outputs:['G3','G4','G5','G6']},
    'half-adder': {gates:[
      gate('XOR',['A','B'],.5,.27,'只有一个开关打开时，和的低位是 1。上面的异或门已经算出了这一位。'),
      gate('AND',['A','B'],.5,.73,'同一个开关可以给两扇门送信号。下面的与门只检查两个 1 是否相加，决定要不要进位。')
    ],outputs:['G1','G2'],missing:['G2:1','Y:1'],intro:'上面的线已经接好。点 A、B，看 Sum 怎样随两个输入变化。下半部分用同一对输入判断进位，现在给它补两根线。'},
    'add-the-incoming-bit': {gates:[
      gate('XOR',['A','B'],.20,.27,'第一扇异或门先算 A 加 B 的低位。'),
      gate('XOR',['G1','Cin'],.78,.5,'第二扇异或门把刚算出的低位和传来的 Cin 再加一次，只留下低位。')
    ],outputs:['G2']},
    'full-adder': {gates:[
      gate('XOR',['A','B'],.22,.12,'先算 A 加 B 的低位，送去和 Cin 相加。'),
      gate('AND',['A','B'],.54,.86,'A、B 同为 1 时，第一次相加产生进位。'),
      gate('XOR',['G1','Cin'],.54,.18,'上一关接好的两次异或已经给出了 Sum。'),
      gate('AND',['G1','Cin'],.54,.52,'第一次的低位和 Cin 都为 1 时，第二次相加也会进位。'),
      gate('OR',['G2','G4'],.86,.70,'两次相加中，只要有一次进位，Cout 就该亮。用或门合并这两个结果。')
    ],outputs:['G3','G5'],missing:['G5:0','G5:1','Y:1'],intro:'Sum 已经接好。先点 A、B，让它们都为 1，看最下方与门输出 1。这是第一次相加的进位。另一个与门负责第二次进位，这一关只把两次进位合到 Cout。'},
    'let-one-signal-through': {gates:[gate('AND',['B','S'],.5,.5,'S 为 0，门就关上。S 为 1，B 的值才可以通过。')],outputs:['G1']},
    mux: {gates:[
      gate('NOT',['S'],.20,.35,'B 要在 S 开时通过，A 恰好相反。非门把“S 关着”变成 1。'),
      gate('AND',['A','G1'],.54,.18,'这条路负责 A。把反过来的 S 送进去，它就只在 S 为 0 时放行。'),
      gate('AND',['B','S'],.54,.78,'上一关已经接过这一条路，S 为 1 时它放行 B。'),
      gate('OR',['G2','G3'],.86,.50,'两条路只会放行其中一路。或门把放行的数送给同一盏灯。')
    ],outputs:['G4'],missing:['G2:1','G4:0'],intro:'B 和 S 的与门已经接好，这就是上一关的电路。现在给 A 加一条只在 S 关着时放行的路，再把它送到同一盏灯。'},
    'mini-alu': {gates:[
      gate('XOR',['A','B'],.16,.15,'异或门给出 A 加 B 的低位，OP 为 0 时选这个结果。'),
      gate('AND',['A','B'],.16,.49,'这扇与门计算 A 和 B 的按位与，OP 为 1 时选这个结果。'),
      gate('NOT',['OP'],.16,.95,'选择开关现在叫 OP。把它反过来，就能选中第一种运算。'),
      gate('AND',['G1','G3'],.54,.26,'上方入口要接第一种运算的结果，OP 为 0 时这一路才能通过。'),
      gate('AND',['G2','OP'],.54,.66,'下方入口要接第二种运算的结果，OP 为 1 时这一路才能通过。'),
      gate('OR',['G4','G5'],.86,.5,'这是上一关选择器的出口，它把选中的结果送到灯 Y。')
    ],outputs:['G6'],missing:['G4:0','G5:0'],intro:'右边是上一关的选择器。左边三扇门已经各算出一个结果。你只需把两个运算结果分别接到选择器的两个入口，再拨 OP 看灯选了哪一个。'}
  };
  function seed(l) {
    const p=plans[l.id];
    if(!p?.missing)return null;
    const nodes=p.gates.map((g,i)=>{
      const id='G'+(i+1);
      return {id,gate:g.type,position:g.position,pins:g.pins.map((src,k)=>p.missing.includes(id+':'+k)?'':src)};
    });
    return {nodes,outputs:p.outputs.map((src,i)=>p.missing.includes('Y:'+i)?'':src)};
  }
  function practice(l,saved) {
    return !!plans[l.id]?.missing && (saved.boardMode??(saved.nodes||saved.outputs?'free':'practice'))==='practice';
  }
  function match(l,d) {
    const p=plans[l.id], used=new Set(), mapped=new Map();
    const resolve=id=>mapped.get(id)?.id??id;
    for(const [i,g] of p.gates.entries()){
      const key='G'+(i+1), wanted=g.pins.map(resolve);
      const candidates=(d.nodes||[]).filter(n=>!used.has(n.id)&&n.gate===g.type);
      const score=n=>n.pins.filter(pin=>pin&&wanted.includes(pin)).length*4+Number(n.id===key);
      const node=candidates.sort((a,b)=>score(b)-score(a))[0];
      if(node){mapped.set(key,node);used.add(node.id);}
    }
    return mapped;
  }
  function layout(l,d) {
    const p=plans[l.id],mapped=match(l,d),positions=new Map();
    p.gates.forEach((g,i)=>{const n=mapped.get('G'+(i+1));if(n)positions.set(n.id,g.position);});
    const rest=(d.nodes||[]).filter(n=>!positions.has(n.id));
    return (d.nodes||[]).map(n=>({...n,position:positions.get(n.id)??{x:(rest.indexOf(n)+1)/(rest.length+1),y:1}}));
  }
  function next(l,d) {
    const plan=plans[l.id],rows=Logic.combinations(l),input=d.input??rows[0];
    if(Logic.truth(l,d).every((v,i)=>v===l.expected[i])){
      const now=rows.findIndex(row=>row.every((v,i)=>v===input[i]));
      // 相邻两种拨法只改一个开关，可以连续试遍每一种输入。
      const order=rows.length===8?(['mux','mini-alu'].includes(l.id)?[0,4,5,7,6,2,3,1]:[0,4,6,7,5,1,3,2]):
        rows.length===4?[0,2,3,1]:[0,1];
      const other=order[(order.indexOf(now)+1)%order.length],i=input.findIndex((v,k)=>v!==rows[other][k]);
      const lights=word=>l.outputs.map((name,k)=>name+(word[k]==='1'?' 亮':' 灭')).join('、');
      const [a,b,s]=input;
      const why=l.id==='half-adder'||l.id==='full-adder'?
        '当前 '+input.join(' + ')+' = '+input.reduce((sum,v)=>sum+v,0)+'。Sum 表示留下的个位，Cout 亮表示向左进一位。':
        l.id==='mux'?'现在 S 为 '+s+'，Y 读取 '+(s?'B':'A')+' 的 '+(s?b:a)+'。':
        l.id==='mini-alu'?'异或的结果是 '+(a^b)+'，按位与的结果是 '+(a&b)+'。现在 OP 为 '+s+'，Y 显示'+(s?'按位与':'异或')+'的结果。':'每次只动一个开关，可以看出它影响哪盏灯。';
      return {kind:'test',title:'电路已接通，试一下开关',switchIndex:i,
        action:'现在'+lights(l.expected[now])+'。点一下 '+l.inputs[i]+'，预期'+lights(l.expected[other])+'。',
        reason:why+'按「检查并通关」会检验全部 '+rows.length+' 种拨法。'};
    }
    const mapped=match(l,d),resolve=id=>mapped.get(id)?.id??id;
    function wire(src,node,k,reason) {
      const name=node?node.id+' 左侧入口 '+(k+1):'灯 '+l.outputs[k]+' 左侧圆点';
      const old=node?node.pins[k]:d.outputs?.[k];
      return {kind:'wire',from:'s:'+src,to:node?'g:'+node.id+':'+k:'y:'+k,title:'把 '+src+' 接到'+name,
        action:'按住 '+src+' 右侧金色圆点，拖到'+name+'再松手。'+(old?'这会换下来自 '+old+' 的线。':''),
        reason};
    }
    for(const [i,g] of plan.gates.entries()){
      const n=mapped.get('G'+(i+1));
      if(!n)return {kind:'add',gate:g.type,title:'放入一扇'+names[g.type],action:'从元件栏按住「'+names[g.type]+' '+g.type+'」，拖到电路中间的空位再松手。',reason:g.why};
      const wanted=g.pins.map(resolve),swapped=wanted.slice().reverse();
      const fit=list=>list.filter((s,k)=>s===n.pins[k]).length;
      const ordered=fit(swapped)>fit(wanted)?swapped:wanted;
      const k=ordered.findIndex((src,k)=>n.pins[k]!==src);
      if(k>=0)return wire(ordered[k],n,k,g.why);
    }
    const k=plan.outputs.findIndex((src,k)=>d.outputs?.[k]!==resolve(src));
    return wire(resolve(plan.outputs[k]),null,k,'把已经算好的信号送到 '+l.outputs[k]+'，灯就能显示它是 0 还是 1。');
  }
  for(const l of studyCourse){
    const p=plans[l.id];
    if(p?.intro)l.lesson=p.intro;
    if(l.startingCircuit && p){
      l.startingCircuit.nodes=layout(l,l.startingCircuit);
    }
  }
  window.CircuitCourse={matches:l=>!!plans[l.id],hasPractice:l=>!!plans[l.id]?.missing,practice,seed,layout,next};
})();
