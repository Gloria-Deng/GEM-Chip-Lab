(() => {
  const ops={
    AND:(a,b)=>a&b, OR:(a,b)=>a|b, XOR:(a,b)=>a^b, NOT:a=>a^1,
    NAND:(a,b)=>(a&b)^1,NOR:(a,b)=>(a|b)^1,XNOR:(a,b)=>(a^b)^1
  };
  function combinations(lesson){
    return lesson.expected.map((_,i)=>lesson.inputs.map((v,j)=>(i>>(lesson.inputs.length-1-j))&1));
  }
  function simulate(lesson,d,inputs){
    const nodes=d.nodes||[], outputs=d.outputs||[], signals={};
    lesson.inputs.forEach((name,i)=>signals[name]=inputs[i]);
    const byId=new Map(nodes.map(n=>[n.id,n]));
    function value(id){
      if(Object.hasOwn(signals,id))return signals[id];
      const n=byId.get(id);
      if(!n)return null;
      signals[id]=null;
      const pins=n.pins.map(value);
      signals[id]=pins.includes(null)?null:ops[n.gate](...pins);
      return signals[id];
    }
    nodes.forEach(n=>value(n.id));
    return {signals,result:lesson.outputs.map((o,i)=>signals[outputs[i]]??null)};
  }
  function truth(lesson,d){
    return combinations(lesson).map(inputs=>simulate(lesson,d,inputs).result.map(v=>v===null?'·':v).join(''));
  }
  function hardware(saved){
    const tables = {};
    for(const id of ['full-adder','mux']){
      const lesson=window.foundationLessons.find(l=>l.id===id);
      if(saved[id]&&lesson) tables[id]=truth(lesson,saved[id]);
    }
    function add(a,b){
      if(!tables['full-adder'])return (a+b)|0;
      let c=0,out=0;
      for(let i=0;i<32;i++){
        const row=tables['full-adder'][(((a>>>i)&1)<<2)|(((b>>>i)&1)<<1)|c];
        out|=(+row[0])<<i;c=+row[1];
      }
      return out;
    }
    function mux(a,b,s){
      if(!tables.mux)return s?b:a;
      let out=0;
      for(let i=0;i<32;i++){
        const idx=(((a>>>i)&1)<<2)|(((b>>>i)&1)<<1)|Number(Boolean(s));
        out|=(+tables.mux[idx])<<i;
      }
      return out;
    }
    return {add,mux};
  }
  window.Logic={ops,simulate,combinations,truth,hardware};
})();
