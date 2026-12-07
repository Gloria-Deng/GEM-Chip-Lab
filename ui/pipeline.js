import { stages, algebra, schedule, cacheAccesses, timing, timingDesigns, traceToInstructions } from '../engine/pipeline.js';
import { session } from './session.js';

const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const hex = number => "0x" + number.toString(16).padStart(2, "0");
const decimal = number => number.toFixed(2);
function traceExample() {
  const trace = session.lastRVTrace;
  if (!Array.isArray(trace) || !trace.length) {
    return { message: "请先去汇编实验，成功运行一次程序，然后回来分析。" };
  }
  const hasStop = session.lastRVTraceInfo?.hasStop ?? (trace.at(-1).op.toLowerCase() === "ebreak");
  const length = session.lastRVTraceInfo?.length ?? (trace.length - Number(hasStop));
  const converted = traceToInstructions(trace, 12, true);
  return converted.message ? converted : { ...converted, length, hasStop };
}

function lessonSchedules(lesson) {
  const main = schedule(lesson.code, { forwarding: lesson.forwarding ?? true });
  const other = lesson.compare
    ? schedule(lesson.compare, { forwarding: lesson.compareForwarding ?? true })
    : null;
  return [main, other];
}

function button(label, patch, { selected, disabled = false, primary = false } = {}) {
  const state = selected == null ? "" : ' aria-pressed="' + selected + '"';
  return '<button type="button" class="btn' + (primary || selected ? " primary" : "") +
    '"' + state + (disabled ? " disabled" : "") +
    ' data-click="patch" data-arg="' + escape(JSON.stringify(patch)) + '">' +
    escape(label) + '</button>';
}

function choiceButtons(options, selected, key = "answer") {
  return '<div class="sim-buttons" role="group">' +
    options.map(option =>
      button(option, { [key]: option }, { selected: option === selected }),
    ).join("") + '</div>';
}

export function renderTimeline(result, title, shown) {
  return '<div class="sim-panel"><div class="sim-title"><strong>' + escape(title) +
    '</strong><span class="sim-caption">' + (shown >= result.cycles
      ? result.cycles + ' 拍　·　停顿 ' + result.stalls + ' 拍　·　CPI ' + decimal(result.cpi)
      : '第 ' + shown + ' / ' + result.cycles + ' 拍') +
    '</span></div><div class="sim-scroll" tabindex="0" aria-label="流水线时间表，可横向滚动">' +
    '<table class="sim-timeline"><thead><tr><th scope="col">指令</th>' +
    Array.from({ length: result.cycles }, (_, index) =>
      '<th scope="col"' + (shown === index + 1 ? ' class="sim-current"' : "") + '>' +
      (index + 1) + '</th>',
    ).join("") + '</tr></thead><tbody>' +
    result.rows.filter(row => !row.ghost || row.marks.findIndex(Boolean) < shown).map(row =>
      '<tr><th scope="row"><code>' + escape(row.text) + '</code></th>' +
      Array.from({ length: result.cycles }, (_, index) => {
        const mark = index < shown ? row.marks[index] : "";
        const color = mark?.includes("停") ? "hold" : mark?.includes("×") ? "flush" : mark;
        return '<td' + (shown === index + 1 ? ' class="sim-current"' : "") + '>' +
          (mark ? '<span class="sim-stage ' + color + '">' + mark + '</span>' : '·') + '</td>';
      }).join("") + '</tr>',
    ).join("") + '</tbody></table></div>' +
    '<p class="sim-caption">' + escape(result.events.find(event =>
      event.startsWith("第 " + shown + " 拍"),
    ) || (shown > result.cycles ? "此序列已完成。" : "本拍没有停顿或冲刷。")) + '</p></div>';
}

function cycleControls(shown, limit, key) {
  return '<div class="sim-buttons">' +
    button("上一拍", { [key]: shown - 1 }, { disabled: shown <= 1 }) +
    button("下一拍", { [key]: shown + 1 }, { disabled: shown >= limit, primary: true }) +
    button(shown === limit ? "回到开头" : "显示全部", { [key]: shown === limit ? 1 : limit }) + '</div>';
}

function renderPipeline(lesson, draft) {
  const [main, other] = lessonSchedules(lesson);
  const limit = Math.max(main.cycles, other?.cycles ?? 0);
  const shown = Math.min(draft.cycle ?? 1, limit);
  let html = '<details class="sim-model"><summary>本实验的流水线规则</summary>' +
    '<p>顺序单发，每级一拍，取指与数据访存可同时进行。WB 写寄存器的同一拍 ID 可读新值。' +
    '开启转发时，EX 末得到计算结果，MEM 末得到加载值，下一拍 EX 可用。' +
    '为方便比较，每条指令都走完五级，只有需要更新寄存器的指令在 WB 写回。' +
    '停表示阶段保持，× 表示冲刷。CPI 用片段总周期数除以已完成指令数，包含流水线的填充与排空。</p></details>' +
    cycleControls(shown, limit, "cycle") + renderTimeline(main, lesson.labels?.[0] ||
      (lesson.forwarding === false ? "关闭转发" : "开启转发"), shown);
  if (other) html += renderTimeline(other, lesson.labels[1], shown);

  const answers = lesson.choices ?? (lesson.metric === "reorder" ? lesson.labels : [0, 1, 2, 3, 4]);
  html += '<p class="sim-question">' + escape(lesson.question) + '</p>' +
    choiceButtons(answers, draft.answer);
  if (lesson.followUp) {
    html += '<p class="sim-question">' + escape(lesson.followUp) + '</p>' +
      choiceButtons([6, 7, 8, 9, 10], draft.extra, "extra");
  }
  if (lesson.metric === "reorder") {
    html += '<div class="sim-analysis">' + button("分析我运行的程序", { analyze: true, traceCycle: 1 }) + '</div>';
    if (draft.analyze) {
      const example = traceExample();
      if (example.message) {
        html += '<p class="sim-caption">' + escape(example.message) + '</p>';
      } else {
        const result = schedule(example.instructions);
        const traceShown = Math.min(draft.traceCycle ?? 1, result.cycles);
        html += '<p class="sim-caption">取最近一次成功运行的前 ' +
          example.instructions.length + ' 条动态指令，全程 ' + example.length +
          ' 条。下方指标统计这段样本，按开启转发、顺序取指模拟。' +
          (example.hasStop ? '结尾的 ebreak 是停止标记，样本在此之前结束。' : '') + '</p>' +
          cycleControls(traceShown, result.cycles, "traceCycle") +
          renderTimeline(result, "我的汇编程序", traceShown);
      }
    }
  }
  return html;
}

function renderCache(lesson, draft) {
  const sets = draft.sets ?? 2;
  const result = cacheAccesses(lesson.addresses, { sets });
  const shown = draft.access ?? 0;
  const steps = result.steps.slice(0, shown);
  const current = steps.at(-1);
  const lines = current?.lines ?? Array(sets).fill(null);
  const heading = ["地址", "块号", "组", "标记", "偏移", "结果", "耗时", "累计"];
  const accessCards = lesson.addresses.map((addr, index) =>
    '<code' + (shown === index + 1 ? ' class="sim-current"' : "") + '>' + hex(addr) + '</code>',
  ).join("");
  const cacheControls = lesson.setOptions?.map(option => button(option + " 组", {
    sets: option, access: 0,
  }, { selected: option === sets })).join("") ?? "";
  return '<p class="sim-caption">初始缓存为空，每块 8 字节，每组一个位置。命中用 1 拍，缺失另加 5 拍。' +
    '块号 = 地址整除 8，组号 = 块号对组数取余，标记 = 块号整除组数。</p>' +
    '<div class="sim-buttons">' + cacheControls + '</div>' +
    '<div class="sim-title"><strong>访问顺序</strong><div class="sim-addresses">' + accessCards + '</div></div>' +
    '<div class="sim-buttons">' + button("下一次访问", { access: shown + 1 }, {
      disabled: shown >= result.steps.length, primary: true,
    }) + button("清空并重来", { access: 0 }, { disabled: !shown }) + '</div>' +
    '<div class="sim-cache">' + lines.map((tag, index) =>
      '<div class="sim-slot"><strong>组 ' + index + '</strong><span>' +
      (tag === null ? "空" : "标记 " + tag) + '</span></div>',
    ).join("") + '</div>' +
    '<div class="sim-scroll" tabindex="0" aria-label="缓存访问记录，可横向滚动"><table class="sim-table"><thead><tr>' +
    heading.map(label => '<th scope="col">' + label + '</th>').join("") + '</tr></thead><tbody>' +
    (steps.length ? steps.map(item =>
      '<tr>' + [
        hex(item.address), item.block, item.set, item.tag, item.offset,
        item.hit ? "命中" : item.previousTag === null ? "缺失 · 装入" : "缺失 · 替换",
        item.cost + " 拍", item.cycles + " 拍",
      ].map(value => '<td>' + value + '</td>').join("") + '</tr>',
    ).join("") : '<tr><td colspan="8">点「下一次访问」取第一个地址。</td></tr>') +
    '</tbody></table></div>' +
    (current ? '<p class="sim-caption">前 ' + shown + ' 次命中 ' + steps.filter(item => item.hit).length +
      ' 次，平均每次 ' + decimal(current.cycles / shown) + ' 拍。</p>' : "") +
    '<p class="sim-question">' + escape(lesson.question) + '</p>' +
    choiceButtons(lesson.metric === "bestSet" ? ["2 组", "4 组"] : [8, 12, 14, 18, 24], draft.answer);
}

function renderClock(lesson, draft) {
  return '<p class="sim-caption">两种设计都执行以下三条指令。段延迟单位为 ns。</p>' +
    '<div class="sim-code">' + algebra.map(inst => '<code>' + escape(inst.text) + '</code>').join("") + '</div>' +
    '<div class="sim-scroll" tabindex="0" aria-label="电路时序对比，可横向滚动"><table class="sim-table"><thead><tr>' +
    ["设计", ...stages, "周期数", "CPI", "时钟周期", "总时间"].map(name => '<th scope="col">' + name + '</th>').join("") +
    '</tr></thead><tbody>' + timingDesigns.map((design, index) => {
      const result = timing(design);
      const measured = draft["measure" + index];
      return '<tr><th scope="row">' + design.name + '</th>' +
        design.delays.map(delay => '<td>' + delay.toFixed(1) + '</td>').join("") +
        [result.cycles, decimal(result.cpi), measured ? decimal(result.period) + " ns" : "—",
          measured ? decimal(result.time) + " ns" : "—",
        ].map(value => '<td>' + value + '</td>').join("") + '</tr>';
    }).join("") + '</tbody></table></div>' +
    '<div class="sim-buttons">' + timingDesigns.map((design, index) =>
      button("测量" + design.name, { ["measure" + index]: true }, { selected: !!draft["measure" + index] }),
    ).join("") + '</div>' +
    '<p class="sim-question">' + escape(lesson.question) + '</p>' +
    choiceButtons(timingDesigns.map(design => design.name), draft.answer);
}

function feedback(expected, answer, success, hint) {
  if (answer == null) return { ok: false, message: "请先在操作台选择答案。" };
  return answer === expected ? { ok: true, message: success } : { ok: false, message: hint };
}

function checkPipeline(lesson, draft) {
  const [main, other] = lessonSchedules(lesson);
  switch (lesson.metric) {
    case "ex": {
      const row = main.rows.find(item => item.marks[2] === "EX");
      return feedback(lesson.choices[row.index], draft.answer,
        "答对了。第 3 拍三条指令分别在 EX、ID、IF。",
        "切到第 3 拍，沿着这一列找 EX。");
    }
    case "stalls":
      return feedback(main.stalls, draft.answer, "数据停顿共 " + main.stalls + " 拍，总计 " +
        main.cycles + " 拍完成。每个 ID停格子对应一拍等待。", "逐拍找 ID停，每一列最多计一拍。");
    case "saved":
      return feedback(main.cycles - other.cycles, draft.answer, "关闭转发用 " + main.cycles +
        " 拍，开启用 " + other.cycles + " 拍。ALU 结果从 EX 送给下一拍的 EX。",
      "展开两张时间表，分别查看最后一条指令在哪一拍写回，再相减。");
    case "flushed": {
      const stagesCleared = stages.filter(stage =>
        main.rows.some(row => row.marks.includes(stage + "×")),
      ).join(" 与 ");
      return feedback(stagesCleared, draft.answer, "冲刷发生在 EX 确认跳转的一拍，IF 与 ID 的候选被清除，" +
        "目标地址下一拍开始取指。", "观察第 3 拍，读取两格 × 前面的阶段名称。");
    }
    case "reorder": {
      const best = main.cpi < other.cpi ? main : other;
      if (draft.answer !== lesson.labels[Number(best === other)]) {
        return {
          ok: false,
          message: draft.answer == null ? "请先选择 CPI 更低的顺序。" :
            "两个版本的指令数相同，比较停顿和总周期就能判断 CPI 高低。",
        };
      }
      return feedback(best.cycles, draft.extra, "原顺序 " + main.stalls + " 拍停顿，CPI " +
        decimal(main.cpi) + "。重排后 " + other.stalls + " 拍停顿，CPI " + decimal(other.cpi) +
        "。独立的 addi 填了 lw 等数据的那拍。", "展开重排后的时间表，找到最后一格 WB 的拍数。");
    }
  }
}

function checkCache(lesson, draft) {
  if (lesson.metric === "bestSet") {
    const results = lesson.setOptions.map(sets => ({ ...cacheAccesses(lesson.addresses, { sets }), sets }));
    const best = results.reduce((first, second) => first.hits >= second.hits ? first : second);
    return feedback(best.sets + " 组", draft.answer, results[0].sets + " 组命中 " +
      results[0].hits + " 次，" + results[1].sets + " 组命中 " + results[1].hits +
      " 次。增加组数后，块 0 和块 2 可以同时留在缓存。", "逐次比较两个块的组号与标记，看返回访问时旧块是否还在。");
  }
  const result = cacheAccesses(lesson.addresses);
  return feedback(result.cycles, draft.answer, result.hits + " 次命中加 " + result.misses +
    " 次缺失，一共 " + result.cycles + " 拍。命中只用一拍，每次缺失还要加五拍。", "逐次访问，查看最后一行的累计耗时。");
}

function checkClock(draft) {
  const [off, on] = timingDesigns.map(timing);
  const fastest = timingDesigns[Number(on.time < off.time)];
  return feedback(fastest.name, draft.answer, "关闭转发用 " + decimal(off.time) +
    " ns，开启转发用 " + decimal(on.time) + " ns。节省的两拍被更长的时钟周期抵消。",
  "点测量对比时钟周期，用周期数乘各自的时钟周期来比较总时间。");
}
export const pipelineUI = {
  render(lesson, draft = {}) {
    let content;
    if (lesson.type === "cache-lab") content = renderCache(lesson, draft);
    else if (lesson.type === "clock-lab") content = renderClock(lesson, draft);
    else content = renderPipeline(lesson, draft);
    return '<div class="sim-lab">' + content + '</div>';
  },
  check(lesson, draft = {}) {
    if (lesson.type === "cache-lab") return checkCache(lesson, draft);
    if (lesson.type === "clock-lab") return checkClock(draft);
    return checkPipeline(lesson, draft);
  },
};
