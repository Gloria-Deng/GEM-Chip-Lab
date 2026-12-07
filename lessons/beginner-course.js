import { pipelineLessons } from './pipeline-lessons.js';
import { assemblyLessons } from './assembly-lessons.js';
import { assemblySteps } from './assembly-steps.js';
import { foundationLessons } from './foundations.js';
import { logicSteps } from './logic-steps.js';
import { openCoreLessons } from './open-cores.js';
import { performanceSteps } from './performance-steps.js';

function lights(id,title,goal,lesson,weights,target,details){
  return {id,title,goal,lesson,weights,target,chapter:'bits',type:'bits',...details};
}
const firstSteps=[
  lights('lamp-off','把刚才的灯关掉','让亮着的灯熄灭。','把上一步向右拨的开关往左拖回来，看灯怎么变。',[1],0,{
    startBits:[1],prior:'你已经把一盏灯点亮了。',next:'同一个开关也能把灯关掉。',worked:'开关显示 1 时灯亮，开关显示 0 时灯灭。',
    hints:['先看灯下面的滑块。','现在开关上的 1 表示灯亮着。','把滑块拖到左边，等它显示 0，再按“检查并通关”。'],
    bridge:'下一关给每盏灯配一张有小圆点的卡。',review:'first-bit'
  }),
  lights('lamp-right','两张卡，只开右灯','只打开右灯，让它卡上的一个点亮起来。','每盏灯下面有一张点卡。灯亮，那张卡的点就算进去；灯灭，这张卡就算 0。先只看右边。',[2,1],1,{
    prior:'一盏灯可以亮，也可以灭。',next:'两盏灯各有一个开关，可以分开控制。',worked:'两灯都灭时，虽然卡上印着点，两张卡算进去的都是 0。',
    hints:['找只有一个点的那张卡。','看看它下方的开关。','保持左灯关着，把右灯的开关向右拖。'],
    bridge:'右灯管 1 个点。下一关只开左灯，再数一次。',review:'lamp-off'
  }),
  lights('lamp-left','换到左边，数一数','关掉右灯，打开左灯，数到 2 个点。','右卡有 1 个点，左卡有 2 个点。开一盏灯，就点亮它那张卡上的全部圆点。',[2,1],2,{
    startBits:[0,1],prior:'上一步只开右灯，你数到了 1 个点。',next:'这次也只开一盏灯，换个位置试试。',worked:'只开右灯，左卡算 0，右卡算 1，总数是 1。',
    hints:['先把亮着的右灯关掉。','打开左灯，数一数左卡上亮起来的点。','左亮右灭就有 2 个点。'],
    bridge:'同样是亮一盏灯，亮的位置不同，表示的数也会不同。',review:'lamp-right'
  }),
  lights('lamp-together','把两张卡的点合起来','保持左灯亮，再点亮右灯，凑出 3 个点。','把所有亮着的点放在一起数。左卡上有两个，右卡上有一个。两张都亮时，可以依次数出一、二、三。',[2,1],3,{
    startBits:[1,0],prior:'左卡单独贡献 2 个点。',next:'保留这 2 个点，把右卡的点也加进来。',worked:'如果只开右灯，左卡贡献 0，右卡贡献 1，总数是 1。',
    hints:['看看现在亮着的是哪一张。','还差 1 个点。','保持左灯亮，打开右灯。'],bridge:'接下来用两个数字把两盏灯的样子记下来。',review:'lamp-left'
  }),
  {
    id:'read-lamps',chapter:'bits',type:'choice',title:'把灯的样子写下来',
    prior:'你已经分别开关过左右两盏灯。',next:'从左到右，每盏灯各写一个数字。',goal:'看图，选出两盏灯从左到右的记录。',
    lesson:'亮灯写 1，灭灯写 0。两个位置都要写，顺序跟灯在图上的位置一样。',
    prompt:'题目要求左灯亮、右灯灭。把开关拨成这个样子，从左到右写出来是什么？',
    options:['01','10','11'],correct:1,
    explanations:['01 是左灭、右亮。请从左边的灯读起。','左灯亮写 1，右灯灭写 0，连起来是 10。亮着的左卡有 2 个点。','11 表示两盏都亮。再看一眼右灯。'],
    worked:'另一种摆法：左灯灭、右灯亮。先写 0，再写 1，合在一起是 01。',
    hints:['先看最左边的灯。','左灯亮，所以第一个数字是 1。','右灯灭，第二个数字是 0。选 10。'],
    bridge:'用 0 和 1 按位置记数，就是二进制。两个符号 10 记录了左亮右灭，表示的数量是 2。',review:'lamp-together'
  },
  lights('read-code','照着 01 把灯拨回来','把开关拨成 01，再看看它代表几个点。','把 01 分开看：第一个位置管左灯，第二个位置管右灯。',[2,1],1,{
    startBits:[1,0],showCode:true,targetCode:'01',prior:'刚才你把灯的样子写成了两个数字。',next:'反过来，根据写好的数字摆出灯的样子。',worked:'11 就是左灯亮、右灯也亮；这时两张卡合计 3 个点。',
    hints:['最左边的 0 也占一个位置。','左边的 0 表示左灯灭。','左灯灭、右灯亮，就是 01。'],bridge:'现在你会在灯的样子、二进制记法和点数之间来回读了。',review:'read-lamps'
  }),
  lights('lamp-four','加一张 4 点卡','点亮几张卡，凑出 5 个点。','2 点和 1 点两张卡都在原处。在它们左边加一张 4 点卡。每往左一格，一张卡上的点数就翻一倍。',[4,2,1],5,{
    showCode:true,prior:'2 和 1 两张都亮时，最多是 3 个点。',next:'再添一张卡，就能表示更大的数。',worked:'要凑 6，可以开 4 和 2，关 1。从左到右，开关记作 110。',
    hints:['先找 4 个点的那张卡。','从 4 到 5，还差几个点？','开 4 和 1，关 2。'],bridge:'下一张卡放到 4 的左边，会有两组 4 个点。',review:'read-code'
  }),
  lights('lamp-eight','找到 8 点卡','用新加的 8 点卡和一张旧卡，凑出 9 个点。','四张卡从右往左有 1、2、4、8 个点。这样的记数法给每个位置定下一个数，这个数叫“位权”。',[8,4,2,1],9,{
    showCode:true,prior:'上一关新加的卡有 4 个点。',next:'再往左多一张 8 点卡，原来三张的读法一样。',worked:'如果只开 8 点卡，四个开关记作 1000，表示数量 8。',
    hints:['先开最左边的 8 点卡。','离 9 还差 1。','让最左和最右两盏亮，中间两盏灭。'],bridge:'下一关还是这四张卡，你自己选择要点亮哪几张。',review:'lamp-four'
  })
];
const signStep={
  id:'negative-card',title:'把最左边的卡读成负数',chapter:'asm',type:'number',
  prior:'以前的四张卡从左到右是 8、4、2、1。',next:'为了记负数，可以约定最左边这张算作 −8。',goal:'只有最左一盏亮时，按新的约定读数。',
  lesson:'比 0 小的数叫负数。例如欠 3 元可以记作 −3。现在把最左卡换成 −8，灯亮时算 −8，灯灭时算 0，其余卡片照旧。',
  worked:'0100 只有第二张卡亮。最左灯灭，新读法仍是 4。',example:'卡片：−8　4　2　1\n开关： 1　0　0　0',
  question:'只选中了 −8 这张卡，数值是多少？',answer:-8,hints:['只看开关为 1 的卡。','最左卡现在记作 −8。','填 -8，带上减号。'],
  bridge:'如果右边还有灯亮，就把那些正数加回去。',review:'place-values'
};
const sign=foundationLessons.find(l=>l.id==='twos-complement');
const ordering=[...foundationLessons.filter(l=>l!==sign),...assemblyLessons,...pipelineLessons,...openCoreLessons];
const revisions={
  ...logicSteps,...assemblySteps,...performanceSteps,
  'first-bit':{prior:'从一盏灭着的灯开始。',next:'试着动一下它的开关。',lesson:'按住灯下面的小滑块，往右拖到头再松手。灯亮时开关显示 1，往左拖回来，灯灭时显示 0。',
    example:'家里的灯有开和关两种状态。这里把亮记作 1，把灭记作 0。',goal:'向右拖动开关，让灯亮起来。',bridge:'你刚用 0 和 1 区分了两种状态。现在试试把灯关掉。'},
  'place-values':{before:firstSteps,prior:'你刚用 8 和 1 凑出了 9。',next:'试着多选一张卡，仍然只数亮起来的点。',review:'lamp-eight',
    goal:'用四张卡凑出 13 个点。',lesson:'先选用得上的最大卡，再看还差多少。随时可以关掉一盏灯，试另一种搭法。',
    example:'要凑 11，可以先取 8，还差 3，再取 2 和 1。灯的记法是 1011。',showCode:true,bridge:'你已经会把几个开关读成一个数。接下来让开关的变化沿着线传到另一端。'}
};
const signedLesson={...sign,chapter:'asm',prior:'你会单独读 −8 那张卡了。',next:'右边亮着的正数卡可以加回去。',review:'negative-card',
  lesson:'仍用 −8、4、2、1 四张卡。这种用固定数量的位表示正数、零和负数的方法叫补码。',
  worked:'1010 的左灯贡献 −8，另一盏亮灯贡献 2，合计 −6。',bridge:'接下来计算寄存器里的数时，负数也可以一起参与加法。'};
const lessons=[];
for(const original of ordering){
  const {before=[],example:worked,...changes}=revisions[original.id]||{};
  if(original.id==='rv-add-registers')lessons.push(signStep,signedLesson);
  lessons.push(...before,{...original,...changes,worked:worked??original.worked});
}
// 有专门铺垫的小练习时，回看链接直接回到它。换主题时回到用得上的旧知识。
const recall={
  'match-one-pair':'both-switches','binary-sum-split':'different-inputs','let-one-signal-through':'both-switches',
  'flip-what-you-saved':'hold-last-value','find-instruction-at-pc':'four-bit-register','rv-byte-size':'lamp-eight',
  'rv-read-addi':'rv-find-high-digits','rv-mask-by-hand':'both-switches','rv-bit-operations':'rv-mask-by-hand',
  'rv-address-or-value':'rv-read-one-line','rv-byte-layout':'rv-next-word-address','rv-next-after-call':'rv-countdown',
  'rv-debug-last-term':'rv-count-one-pass','step-one-instruction':'rv-memory-word',
  'pipe-stages':'step-read-cell','pipe-raw':'step-find-writer','pipe-forward':'step-forward-result',
  'pipe-reorder':'step-cpi','cache-local':'step-cache-hit','perf-period':'step-clock-time',
  'cores-issue-width':'step-ready-pair','cores-ready-first':'step-ready-bypass','cores-retire-order':'step-commit-in-order'
};
lessons.forEach((l,i)=>{if(i)l.review=recall[l.id]??l.review??lessons[i-1].id;});
export const studyCourse = lessons;
