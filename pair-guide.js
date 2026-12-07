(() => {
  const matches=l=>l.id==='match-one-pair';
  const names={NOT:'非门',AND:'与门'};

  // 学员可能重放过元件，也可以交换与门的两个入口，按实际接线找到所用的门。
  function gates(d){
    const nodes=d.nodes||[], byId=new Map(nodes.map(n=>[n.id,n]));
    const ands=nodes.filter(n=>n.gate==='AND'), nots=nodes.filter(n=>n.gate==='NOT');
    const and=ands.find(n=>n.id===d.outputs?.[0])||ands.find(n=>n.pins.includes('B'))||ands[0];
    const feeding=and?.pins.map(id=>byId.get(id)).filter(n=>n?.gate==='NOT')||[];
    const not=feeding.find(n=>n.pins[0]==='A')||nots.find(n=>n.pins[0]==='A')||feeding[0]||nots[0];
    return {not,and};
  }
  function layout(d,force=false){
    const {not,and}=gates(d),nodes=d.nodes||[];
    const oldRow=nodes.length===2 && not?.position?.x===.5 && not.position.y===.24 &&
      and?.position?.x===.5 && and.position.y===.76;
    const extra=nodes.filter(n=>n!==not&&n!==and);
    return nodes.map(n=>{
      if(n.position&&!force&&!oldRow)return n;
      const position=n===not?{x:.22,y:.22}:n===and?{x:.78,y:.5}:
        {x:(extra.indexOf(n)+1)/(extra.length+1),y:.92};
      return {...n,position};
    });
  }
  function wire(fromId,to,pin,old,reason){
    const input=to?to.id+' 左侧的入口 '+(pin+1):'灯 Y 左侧的圆点';
    return {kind:'wire',from:'s:'+fromId,to:to?'g:'+to.id+':'+pin:'y:0',
      title:'从 '+fromId+' 拖到 '+(to?to.id+' 的入口 '+(pin+1):'灯 Y'),
      action:'按住 '+fromId+' 右侧的金色圆点，拖到'+input+'再松手。'+(old?'这会换下来自 '+old+' 的线。':''),
      reason};
  }
  function next(l,d){
    const {not,and}=gates(d),input=d.input||[0,0],[a,b]=input;
    if(Logic.truth(l,d).every((v,i)=>v===l.expected[i])){
      const why=a===0&&b===1?'A 关、B 开，两个条件同时满足，灯 Y 亮。':
        '现在 '+(a===1?'A 开着':'A 关着')+'、'+(b===1?'B 开着':'B 关着')+'，灯 Y 灭。';
      const action=a===0&&b===1?'点一下 A，让它从 0 变成 1。保持 B 为 1，看灯会不会熄灭。':
        a===1?'点一下 A，把它关到 0。'+(b?'观察灯是否亮起。':'再点 B，把它开到 1。'):'保持 A 为 0，点一下 B，让它从 0 变成 1。';
      return {kind:'test',title:'线已接对，试试什么情况下灯会亮',action:why+action,
        reason:'分别只改一个开关。四种拨法中，只有 A=0、B=1 时 Y 应该亮；按「检查并通关」可核对四种结果。',
        switchIndex:a===0&&b===0?1:0};
    }
    if(!not||!and){
      const gate=!not?'NOT':'AND';
      return {kind:'add',gate,title:'先放入一扇'+names[gate],action:'把元件栏里的「'+names[gate]+' '+gate+'」拖到画布上。',reason:!not?'A 关着也要算条件成立，需要用非门把 A 的 0 变成 1。':'与门把两个条件合起来，两个入口都是 1 时才点灯。'};
    }
    if(not.pins[0]!=='A')return wire('A',not,0,not.pins[0],'先让非门读取 A。这样 A 关着时，非门右端才会送出 1。');
    const bPin=and.pins[1]==='B'?1:and.pins[0]==='B'?0:and.pins[1]===not.id?0:1;
    if(and.pins[bPin]!=='B')return wire('B',and,bPin,and.pins[bPin],'B 开着时本来就是 1，可以直接送给与门。');
    const nPin=1-bPin;
    if(and.pins[nPin]!==not.id)return wire(not.id,and,nPin,and.pins[nPin],'假如直接接 A，A 关着时与门收到的是 0。改接非门的输出，A 关着时这个入口收到的就是 1。');
    return wire(and.id,null,0,d.outputs?.[0],'现在两个条件已经在与门汇合，把它的输出送给灯。');
  }
  const buttonLabel=step=>({wire:'标出这根线',test:'标出要试的开关',inspect:'看读数说明',add:'标出元件'}[step.kind]);
  function panel(step){
    const h=Bench.html;
    return '<section class="pair-guide" aria-label="当前操作"><div><h3>'+h(step.title)+'</h3><p>'+h(step.action)+'</p>'+
      '<p class="pair-reason" hidden>'+h(step.reason)+'</p></div>'+
      '<button type="button" class="btn pair-help" aria-expanded="false" onclick="Study.hint()">'+
      buttonLabel(step)+'</button></section>';
  }
  window.PairGuide={matches,layout,next,panel,buttonLabel};
})();
