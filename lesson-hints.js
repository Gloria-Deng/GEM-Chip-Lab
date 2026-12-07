(() => {
  const tryThis={
    'read-lamps':'把左灯拨到 1、右灯拨到 0，然后看「从左到右」。先抄左边，再抄右边。',
    'binary-sum-split':'把 A 和 B 都拨到 1。先看「低位 Sum」那盏灯，再看「进位 Cout」那盏灯，按这个顺序选答案。',
    'wait-for-clock':'点「恢复初始状态」，只把 D 拨到 1。先别给时钟脉冲，读「当前 Q」。答题后可以给它一拍，看 Q 何时才变。',
    'four-bit-register':'从初始状态开始，EN 开着，依次用 0011、1001 各走一拍。再关 EN、把 D 改成 0110，走第三拍，看 Q 里留下哪几盏灯。',
    'find-instruction-at-pc':'把「PC 指向地址」调到 1，读出「读到的指令」。再切到 2，就能看清找的是哪一行。',
    'program-counter':'题设的 R0 固定是 5，把 R2 选成 2。先看「比较」这一行，再读出「下一条 PC」。',
    'execute-one-li':'从进度 0 点一次「执行下一条」。看 R2 从原来的 4 变成多少。',
    'first-program':'从进度 0 起逐次点「执行下一条」。头两次看两个寄存器各存进了什么，第三次再读 R2。',
    'rv-byte-size':'在「取几组」选 2，对照「总位数」和「分成字节」。数一数两个四位组能拼出几个完整字节。',
    'rv-hex-prefix':'高位选 1、低位选 A。照着「十进制」一行，先算 1 × 16，再加 A 代表的数。',
    'rv-find-high-digits':'把立即数选成 23，核对显示的机器码是 0x01700313。跳过 0x，从左边数三个数字，与「高 12 位」比较。',
    'rv-read-addi':'先读地址 0 的数 0x01400513。实验中看看哪个十进制立即数会让「高 12 位」出现 014。',
    'rv-read-one-line':'「原来的 x5」选 6，「立即数」选 3。分别读「执行后 x5」和「执行后 x10」，找出新结果写到了哪里。',
    'negative-card':'只开 −8 那张卡，核对「四位记法」为 1000。看「数值」前的负号。',
    'twos-complement':'把四个开关从左到右拨成 1101，对照「亮卡相加」，从 −8 开始把亮着的正数加进去。',
    'rv-mask-by-hand':'把掩码拨成 00001111。比较「原数」和「按位与」右边四位，再比较左边四位。',
    'rv-address-or-value':'把「a0 里的地址」选为 100。先看「读取位置」，再读「读到 a1」，题目问的是第二个数。',
    'rv-next-word-address':'起始地址选 260。「这一个整数占用」的最后一个格子是多少？再往后数一格。',
    'rv-byte-layout':'先把读取地址选成 300，记下最右边那个字节。再选 301，看「读到的字节」变成哪两个字符。',
    'rv-follow-label':'把 a0 选成 0，看「将要执行」；再选 1，比较两条路线。题目问 a0 为 0 的那条。',
    'rv-count-one-pass':'从进度 0 点一次「执行一趟循环」，停在进度 1。按「剩余、累计」的顺序读这两个数。',
    'rv-array-one-pass':'点「执行一趟循环」。先读「下一项地址、剩余、累计」，最后看回到开头时能否继续。',
    'rv-next-after-call':'调用地址选 20，在进度 0 点「执行 jal」。比较 PC 和 ra，返回时要用的是 ra。',
    'rv-which-return-survives':'把调用地址设为 48。进度 0 时看旧 ra，再点「执行 jal」，看看新 ra 覆盖成多少。',
    'rv-save-slot':'初始 sp 选 400。从进度 0 点一次「执行下一条」看 sp，再点一次看「保存旧 ra 的位置」。',
    'rv-debug-last-term':'先选「直接退出」读累计值，再选「先加当前项」。哪一次把 1、2、3 都算进去了？',
    'step-one-instruction':'从进度 0 逐次点「走一拍」。留意「本拍发生了什么」，分别找出算出地址和真正读到 42 的两拍。',
    'step-two-overlap':'把进度移到 3，每一行是一条指令。沿第 3 列向下读两个格子，看这一拍两条指令各自做什么。',
    'step-read-cell':'把进度移到 4。在小表中找到第二条指令那一行，再向右读第 4 列的格子。',
    'step-find-writer':'让后一条读取 x5，观察「两条指令的关系」。在 add 的第一个位置和 sub 的最后一个位置找同一个名字。',
    'step-forward-result':'选择「x5（前一条的结果）」并打开转发。走到第 3 拍，再走一拍，看看 sub 是否进入 EX。',
    'step-cpi':'把「经过的拍数」选成 6，「完成指令数」选成 4，读下面的除法。平均每条指令的拍数可以有小数。',
    'step-cache-hit':'先选第二次读 15，从进度 0 连续点两次「读取下一地址」。比较第一次装入的地址范围与第二次的结果，再换 16 对照。',
    'step-clock-time':'把甲设为 4 拍、每拍 3 纳秒，与乙的 5 × 2 比较。比较下面两行的纳秒数。',
    'cores-ibex-fill':'指令数选 8，逐拍看两行完成数。分别记下“两级已完成”和“五级已完成”第一次到 8 / 8 的拍数，再相减。',
    'cores-ibex-target-alu':'把实际跳转次数选成 4，对照「共用加法器」和「独立目标加法器」两行拍数，算它们相差几拍。',
    'step-ready-pair':'每拍选 2 条，让 I2 等待 I1。走到第 1 拍读「本拍发射」。再把 I2 改成独立，看同一拍会多谁。',
    'cores-issue-width':'每拍先选 1 条，记下「仍在排队」第一次显示“全部发出”的拍数。恢复初始状态，再在每拍 2 条时做同样的比较。',
    'step-ready-bypass':'每拍选 1 条，走到第 2 拍。对照「本拍发射」和「仍在排队」，找出没等 I1 的那一条。',
    'cores-ready-first':'每拍选 1 条，走到第 3 拍，查看「本拍发射」。题目只要指令编号，例如看到 I2 就填写 2。',
    'step-commit-in-order':'每拍最多提交选 1 条。走到第 4 拍，看哪些还在「已完成，等提交」，再逐拍看「本拍提交」何时轮到 I2。',
    'cores-retire-order':'每拍最多提交选 2 条。从第 4 拍开始，逐拍记下「本拍提交」里的两个名字，找出 I4 首次出现的拍数。'
  };
  function next(l,d){
    if(l.id==='decoder'&&Decoder.guided(l,d)){
      const p=Decoder.page(d),walk=d.walk??{};
      if(p===0)return walk.tried?'你已经用 01 找到了 1 号灯。可以继续试拨其他开关，或点「下一步 →」开始接线。':'先把 A 保持在 0（左侧），再点击 B 拨到 1（右侧），看右侧哪盏灯亮起。';
      if(p===5){
        const checked=Decoder.check(l,d);
        return checked.ok?'四种拨法都已逐一验证，可以点「检查并通关 →」。':'逐一试拨 A 和 B 确认四盏灯。'+checked.message+' 需要修改可点「上一步」。';
      }
    }
    if(l.type==='bits'){
      const values=d.bits??l.startBits??l.weights.map(()=>0);
      const i=l.weights.findIndex((w,i)=>values[i]!==Number(!!(l.target&w)));
      if(i<0)return '开关已经摆对了。观察现在的灯，再按「检查并通关」。';
      const name=values.length===1?'灯下方':values.length===2?(i===0?'左灯下方':'右灯下方'):l.weights[i]+' 点卡下方';
      return '找到'+name+'的开关。它现在是 '+values[i]+'，点一下让它变为 '+(1-values[i])+'，再看灯和读数。';
    }
    if(l.type==='wave'){
      const i=l.expected.findIndex((q,i)=>q!==d.wave?.[i]);
      if(i<0)return '每一拍都已填对，可以按「检查并通关」。';
      const row=l.rows[i],last=i?l.expected[i-1]:l.initial, idx=l.columns.indexOf('EN');
      const reason=l.columns.includes('T')?(row[0]?'T 为 1，把上次的 Q 反过来。':'T 为 0，保留上次的 Q。'):
        idx>=0&&row[idx]===0?'EN 为 0，保留上次的 Q。':'这一拍允许写入，把 D 的 '+row[0]+' 存进 Q。';
      return '看表中第 '+(i+1)+' 拍。拍前 Q 是 '+last+'。'+reason+'在这一行的「我的 Q」填入拍后的数。';
    }
    if(l.type==='choice'&&d.choice===l.correct)return l.explanations[l.correct]+' 可以按「检查并通关」。';
    if(l.type==='number'&&String(d.number??'').trim()!==''&&Number(d.number)===l.answer)return '这个数与题面相符。可以按「检查并通关」。';
    if(tryThis[l.id])return tryThis[l.id];
    if(l.type==='asm')return l.hints[0];
    if(['pipeline-lab','cache-lab','clock-lab'].includes(l.type)){
      if(d.answer!=null){
        const checked=pipelineUI.check(l,d);
        if(checked.ok)return '当前答案与实验相符，可以按「检查并通关」。';
        if(l.metric==='reorder'&&d.answer===l.labels[1]&&d.extra==null)return '顺序已经选好。还要在下一组按钮选出这个顺序用的总拍数。';
      }
      if(l.type==='clock-lab')return !d.measure0?'点击下方「测量关闭转发」，读该行最右侧的总时间。':!d.measure1?'再点「测量开启转发」，比较两行最右侧的纳秒数。':'两次测量都完成了。选择「总时间」较小的设计。';
      if(l.type==='cache-lab'){
        const count=d.access??0;
        if(count<l.addresses.length)return '点「下一次访问」，观察第 '+(count+1)+' 次记录里的「结果」和「累计」。'+(l.metric==='bestSet'?'记下当前组数下是否发生替换。':'');
        return l.metric==='bestSet'?'记下当前命中次数，换另一种组数，以同一串地址再试一次。选择命中较多的组数。':'最后一次访问已经完成。读表格右下角的累计拍数。';
      }
      const target={ex:3,flushed:3,stalls:4}[l.metric],cycle=d.cycle??1;
      if(target&&cycle<target)return '现在是第 '+cycle+' 拍。点「下一拍」走到第 '+target+' 拍，沿该列向下读。';
      return {ex:'看第 3 列，沿写着 EX 的格子往左，认出指令名。',flushed:'看第 3 列，有两个格子带 ×，各读出 × 前面的阶段名。',stalls:'显示完整时间表，沿等数据的那条指令数有几个「ID停」格子。',saved:'在完整的两张表里分别找最后一个 WB，两次的拍数相减。',reorder:'比较两张完整时间表上方的 CPI，再在第二组按钮填写较快顺序最后一个 WB 的拍数。'}[l.metric];
    }
    return l.hints[0];
  }
  window.LessonHints={next};
})();
