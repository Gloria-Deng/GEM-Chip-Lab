(() => {
  const issueDoc = 'https://docs.xiangshan.cc/projects/design/zh-cn/kunminghu-v3/backend/Schedule_And_Issue/IssueQueue/';
  const issueCode = 'https://github.com/OpenXiangShan/XiangShan/blob/kunminghu-v3/src/main/scala/xiangshan/backend/issue/IssueQueue.scala';
  const robDoc = 'https://docs.xiangshan.cc/projects/design/zh-cn/kunminghu-v3/backend/CtrlBlock/Rob/';
  const robCode = 'https://github.com/OpenXiangShan/XiangShan/blob/kunminghu-v3/src/main/scala/xiangshan/backend/rob/Rob.scala';
  const ibexDoc = 'https://ibex-core.readthedocs.io/en/latest/03_reference/pipeline_details.html';
  const ibexExecute = 'https://github.com/lowRISC/ibex/blob/master/rtl/ibex_ex_block.sv';
  const ibexControl = 'https://github.com/lowRISC/ibex/blob/master/rtl/ibex_controller.sv';

  window.openCoreLessons = [
    {
      id: 'cores-ibex-fill',
      title: '两级和五级，哪个先跑完？',
      chapter: 'cores',
      type: 'number',
      goal: '对比两条单发射流水线从空载到完成同一段程序的周期数。',
      lesson: 'Ibex 的两级配置把取指放在 IF，把译码和执行合在 ID/EX。它还可以增加独立的写回阶段。五级模型把同一条指令的工作拆成更多阶段。阶段数会影响第一条指令多久完成，每周期能完成几条则要看流水线如何工作。',
      bridge: '看 Ibex 官方流水线图中的 IF 和 ID/EX。再到 ibex_controller.sv 找 WritebackStage 和 ready_wb_i，看看有独立写回阶段时，控制器怎样等待下一级准备好。',
      example: '教学设定：两条流水线从空载开始，第 1 周期取第一条指令，每周期取 1 条。每一级恰好用 1 周期。程序有 8 条互不依赖的整数指令，无分支和停顿。\n两级：IF → ID/EX\n五级：IF → ID → EX → MEM → WB',
      question: '直到第 8 条指令完成，五级模型比两级模型多用几个周期？',
      hints: [
        '先分别找到两条流水线完成第一条指令的周期。',
        '流水线填好之后，每周期再完成一条，所以两边都要再加 7 周期。',
        '五级是 5 + 7 = 12，两级是 2 + 7 = 9，相差 3 周期。'
      ],
      answer: 3,
      refs: [
        { title: 'Ibex 两级流水线和可选写回阶段', url: ibexDoc },
        { title: 'Ibex 控制器 ibex_controller.sv', url: ibexControl }
      ]
    },
    {
      id: 'cores-ibex-target-alu',
      title: '单独算分支目标能省几拍？',
      chapter: 'cores',
      type: 'number',
      goal: '用同一段程序比较共用 ALU 和另设分支目标加法器的周期数。',
      lesson: '条件分支要比较寄存器，还要算出跳转地址。Ibex 的两级配置在关闭 BranchTargetALU 时复用主 ALU，打开后可以用独立的加法器计算目标。实际等待也受取指内存响应速度影响。',
      bridge: '打开 ibex_ex_block.sv，找 BranchTargetALU 和 branch_target_o。对照两个分支中 branch_target_o 的数据来源，可以看到它如何在独立地址加法器和主 ALU 的结果之间选择。',
      example: '教学设定：流水线已填满，观察区间内完成 24 条指令，其中 6 条是条件分支，4 条实际跳转。每条指令先计 1 周期。实际跳转的分支在关闭独立加法器时额外等 2 周期，打开时额外等 1 周期。其余指令无额外等待。',
      question: '启用独立加法器后，这 24 条指令总共少用几个周期？',
      hints: [
        '只给实际跳转的分支增加等待周期。',
        '两边都先计 24 周期，再分别给 4 条跳转加上各自的等待。',
        '关闭时 24 + 4 × 2 = 32，启用时 24 + 4 × 1 = 28，共节省 4 周期。'
      ],
      answer: 4,
      refs: [
        { title: 'Ibex 指令等待周期表', url: ibexDoc },
        { title: 'Ibex 分支目标加法器 ibex_ex_block.sv', url: ibexExecute }
      ]
    },
    {
      id: 'cores-issue-width',
      title: '双发射遇到数据依赖',
      chapter: 'cores',
      type: 'number',
      goal: '为四条指令排程，判断每周期最多发射两条能带来多少收益。',
      lesson: '发射是把准备好的指令送去执行。香山昆明湖 V3 的发射队列按操作数是否就绪来选指令，也要考虑能够执行它的端口。多个端口提供同时发射的机会，后续指令仍须等它所需的结果。',
      bridge: '在 IssueQueue.scala 中找 canIssueVec 和 deqFuCfgs。前者来自各表项的发射资格，后者描述各端口支持的执行类型。两处一起看，可以理解为什么就绪的两条指令还需要合适的端口才能同发。',
      example: '教学设定：两种队列分别最多发射 1 条、2 条。指令都已入队，每周期从就绪指令中优先选程序顺序靠前的。执行资源够用，结果下一周期起可用。\nI1 生成 x5。\nI2 读取 x5 并生成 x6。\nI3 与其他指令独立。\nI4 读取 x6。',
      question: '从第 1 周期开始，双发射比单发射提前几个周期发射完四条指令？',
      hints: [
        '把 I1 → I2 → I4 写成依赖链。I3 可以独立安排。',
        '双发射的第 1 周期可以同时选 I1 和 I3，下一周期才轮到 I2。',
        '单发射依序在第 1 至 4 周期发射 I1、I2、I3、I4。双发射在第 1 周期发射 I1 和 I3，随后两个周期分别发射 I2 和 I4，提前 1 周期。'
      ],
      answer: 1,
      refs: [
        { title: '香山昆明湖 V3 发射队列设计', url: issueDoc },
        { title: '香山发射队列 IssueQueue.scala', url: issueCode }
      ]
    },
    {
      id: 'cores-ready-first',
      title: '前面的指令在等，后面的先发',
      chapter: 'cores',
      type: 'number',
      goal: '根据依赖结果出现的时间，排出就绪优先的发射顺序。',
      lesson: '香山把等待执行的指令放在发射队列里。等待的操作数变为可用时，队列收到通知，把相应操作数标为就绪，这叫唤醒。已经就绪的较新指令可以先执行，等结果的较早指令稍后再发。',
      bridge: '在 IssueQueue.scala 搜索 wakeupFromWB、wakeupFromIQ 和 finalDeqSelOHVec。跟着输入通知看队列怎样更新，再看发射选择怎样落到具体表项。香山还有推测唤醒，本题只使用题目明确给出的结果可用时间。',
      example: '教学设定：四条指令已入队，每周期最多发射一条，优先选最早的已就绪指令。各指令所需端口都可用。\nI1 第 1 周期可发射，结果从第 4 周期起可用。\nI2 依赖 I1。\nI3 独立，发射后下一周期结果可用。\nI4 依赖 I3。',
      question: '第 3 周期发射哪一条指令？请填写指令编号。',
      hints: [
        '第 1 周期优先发射 I1。I2 到第 4 周期才能用它的结果。',
        '第 2 周期可以发射 I3，下一周期它的结果就可用。',
        '第 3 周期 I2 还在等 I1，I4 已经可以用 I3 的结果，填写 4。'
      ],
      answer: 4,
      refs: [
        { title: '香山昆明湖 V3 发射队列的唤醒机制', url: issueDoc },
        { title: '香山发射队列 IssueQueue.scala', url: issueCode }
      ]
    },
    {
      id: 'cores-retire-order',
      title: '执行可以抢先，提交按程序顺序',
      chapter: 'cores',
      type: 'number',
      goal: '计算多条指令执行完毕后，何时轮到最后一条提交。',
      lesson: '提交是把一条指令的执行结果正式纳入程序状态。香山使用重排序缓冲区（ROB）追踪执行中的指令，保留原来的程序顺序。已完成的较新指令仍会被前面未满足提交条件的指令挡住。',
      bridge: '打开 Rob.scala，查找 deqPtr、isBlockedByOlder 和 commitValidThisLine。沿着队头指针与各表项的判定，观察较早指令的状态怎样影响后面的提交。',
      example: '教学设定：程序依次是 I1、I2、I3、I4。它们分别在第 4、1、2、3 周期末执行完。每周期可从队头按顺序提交至多两条。周期末刚完成的指令，最早下一周期才可提交。没有异常或跳转。',
      question: 'I4 在第几个周期提交？',
      hints: [
        'I2、I3、I4 都较早执行完，但它们要等最前面的 I1。',
        '第 5 周期队头 I1 才能提交。每周期有两个位置，第 5 周期还能提交紧随其后的 I2。',
        '第 6 周期依次提交 I3 和 I4，填写 6。'
      ],
      answer: 6,
      refs: [
        { title: '香山昆明湖 V3 重排序缓冲区设计', url: robDoc },
        { title: '香山重排序缓冲区 Rob.scala', url: robCode }
      ]
    }
  ];

  window.openCoreRefs = [
    {
      name: 'Sodor · 五级教学处理器',
      desc: '对照游戏中的停顿和转发。先在控制通路找 dec_stall，再打开同目录的 dpath.scala，沿着操作数读到执行级。',
      url: 'https://github.com/ucb-bar/riscv-sodor',
      source: 'https://github.com/ucb-bar/riscv-sodor/blob/master/src/main/scala/sodor/rv32_5stage/cpath.scala',
      sourceTitle: '五级控制通路 cpath.scala'
    },
    {
      name: '香山 · 发射队列',
      desc: '从操作数就绪到选中指令。源码中搜索 wakeupFromWB、canIssueVec 和 deqFuCfgs。',
      url: issueDoc,
      source: issueCode,
      sourceTitle: 'IssueQueue.scala'
    },
    {
      name: '香山 · 重排序缓冲区',
      desc: '看按序提交如何处理提前完成的后续指令。源码中搜索 deqPtr 和 isBlockedByOlder。',
      url: robDoc,
      source: robCode,
      sourceTitle: 'Rob.scala'
    },
    {
      name: 'Ibex · 流水线和分支等待',
      desc: '读两级配置的等待周期表，定位主 ALU 与独立分支目标加法器的选择。',
      url: ibexDoc,
      source: ibexExecute,
      sourceTitle: 'ibex_ex_block.sv'
    },
    {
      name: 'Ibex · 取指控制',
      desc: '在控制器中搜索 branch_set_i 和 pc_set_o，查看已确定跳转时怎样更新取指地址。',
      url: 'https://ibex-core.readthedocs.io/en/latest/03_reference/instruction_decode_execute.html',
      source: ibexControl,
      sourceTitle: 'ibex_controller.sv'
    }
  ];
})();
