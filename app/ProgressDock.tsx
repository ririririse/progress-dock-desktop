"use client";

import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

type View = "overview" | "tasks" | "deadlines" | "roadmap";
type TaskDisplay = "bar" | "ring" | "number";
type DeadlineView = "calendar" | "countdown";

type Task = {
  id: string;
  title: string;
  category: string;
  current: number;
  target: number;
  unit: string;
  color: string;
  display: TaskDisplay;
};

type Deadline = {
  id: string;
  title: string;
  category: string;
  date: string;
  color: string;
  note: string;
};

type RoadmapStep = {
  id: string;
  title: string;
  done: boolean;
  stage?: number;
};

type LearningRoadmap = {
  id: string;
  title: string;
  steps: RoadmapStep[];
};

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const STORAGE_TASKS = "progress-dock.tasks.v1";
const STORAGE_DEADLINES = "progress-dock.deadlines.v1";
const STORAGE_ROADMAPS = "progress-dock.roadmaps.v1";
const COLORS = ["#5b67f1", "#ff8b61", "#26a985", "#aa6ee8", "#e7ad32"];

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function localDateTime(date: Date) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function dateOffset(days: number, hour = 20) {
  const value = new Date();
  value.setDate(value.getDate() + days);
  value.setHours(hour, 0, 0, 0);
  return localDateTime(value);
}

const DEFAULT_TASKS: Task[] = [
  { id: "seed-reading", title: "毕业论文文献阅读", category: "学习", current: 32, target: 50, unit: "篇", color: COLORS[0], display: "bar" },
  { id: "seed-words", title: "雅思核心词汇", category: "语言", current: 680, target: 1200, unit: "词", color: COLORS[1], display: "ring" },
  { id: "seed-portfolio", title: "作品集页面", category: "个人项目", current: 7, target: 12, unit: "页", color: COLORS[2], display: "number" },
];

const DEFAULT_DEADLINES: Deadline[] = [
  { id: "seed-data", title: "数据结构课程设计", category: "课程", date: dateOffset(2), color: COLORS[1], note: "提交源码与实验报告" },
  { id: "seed-method", title: "研究方法小组作业", category: "作业", date: dateOffset(8, 23), color: COLORS[0], note: "最终版 PPT" },
  { id: "seed-defense", title: "中期答辩", category: "答辩", date: dateOffset(18, 14), color: COLORS[2], note: "准备 8 分钟汇报" },
];

const DEFAULT_ROADMAPS: LearningRoadmap[] = [
  {
    id: "seed-frontend-roadmap",
    title: "前端 Web 学习路线",
    steps: [
      { id: "seed-html", title: "HTML / CSS", done: true, stage: 0 },
      { id: "seed-js", title: "JavaScript", done: false, stage: 1 },
      { id: "seed-react", title: "React", done: false, stage: 2 },
      { id: "seed-vue", title: "Vue", done: false, stage: 2 },
      { id: "seed-project", title: "项目实战", done: false, stage: 3 },
    ],
  },
];

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function percent(task: Task) {
  return Math.round(clamp((task.current / Math.max(task.target, 1)) * 100, 0, 100));
}

function taskStep(task: Task) {
  if (task.target <= 10) return 0.1;
  if (task.target <= 100) return 1;
  return Math.max(1, Math.round(task.target / 100));
}

function dateKey(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatFullDate(date: Date) {
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(date);
}

function formatDeadlineDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

function countdown(value: string, now: Date) {
  const milliseconds = new Date(value).getTime() - now.getTime();
  const overdue = milliseconds < 0;
  const absolute = Math.abs(milliseconds);
  const days = Math.floor(absolute / 86_400_000);
  const hours = Math.floor((absolute % 86_400_000) / 3_600_000);
  const minutes = Math.floor((absolute % 3_600_000) / 60_000);
  if (overdue) return { label: `已逾期 ${days > 0 ? `${days} 天` : `${Math.max(hours, 1)} 小时`}`, urgent: true, overdue: true };
  if (days > 0) return { label: `${days} 天 ${hours} 小时`, urgent: days <= 3, overdue: false };
  return { label: `${hours} 小时 ${minutes} 分`, urgent: true, overdue: false };
}

function usePersistentState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(fallback);
  const loaded = useRef(false);
  const skipNextWrite = useRef(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      if (saved) {
        skipNextWrite.current = true;
        // Loading device-local state is the external-system synchronization this effect performs.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setValue(JSON.parse(saved) as T);
      }
    } catch {
      // Keep the safe defaults when local storage is unavailable or malformed.
    } finally {
      loaded.current = true;
    }
  }, [key]);

  useEffect(() => {
    if (!loaded.current) return;
    if (skipNextWrite.current) {
      skipNextWrite.current = false;
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);

  useEffect(() => {
    const syncFromAnotherWindow = (event: StorageEvent) => {
      if (event.key !== key || !event.newValue) return;
      try {
        setValue(JSON.parse(event.newValue) as T);
      } catch {
        // Ignore malformed storage updates from another window.
      }
    };
    window.addEventListener("storage", syncFromAnotherWindow);
    return () => window.removeEventListener("storage", syncFromAnotherWindow);
  }, [key]);

  return [value, setValue] as const;
}

function AppIcon({ name }: { name: "overview" | "tasks" | "calendar" | "roadmap" | "widget" | "plus" | "dots" | "close" }) {
  const icons = { overview: "⌂", tasks: "✓", calendar: "▦", roadmap: "↝", widget: "▣", plus: "+", dots: "•••", close: "×" };
  return <span className={`app-icon app-icon-${name}`} aria-hidden="true">{icons[name]}</span>;
}

function Modal({ title, eyebrow, onClose, children }: { title: string; eyebrow: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return createPortal(
    <div className="modal-layer" role="dialog" aria-modal="true" aria-label={title}>
      <button className="modal-backdrop" onClick={onClose} aria-label="关闭弹窗" />
      <section className="modal-card">
        <div className="modal-heading">
          <div><span>{eyebrow}</span><h2>{title}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="关闭"><AppIcon name="close" /></button>
        </div>
        {children}
      </section>
    </div>,
    document.body,
  );
}

function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <div className="color-picker" role="radiogroup" aria-label="选择颜色">
      {COLORS.map((color) => (
        <button key={color} type="button" role="radio" aria-checked={value === color} className={value === color ? "active" : ""} style={{ background: color }} onClick={() => onChange(color)} aria-label={`颜色 ${color}`} />
      ))}
    </div>
  );
}

function TaskForm({ task, onSave, onClose, onDelete }: { task?: Task; onSave: (task: Task) => void; onClose: () => void; onDelete?: () => void }) {
  const [draft, setDraft] = useState<Task>(task ?? { id: uid(), title: "", category: "学习", current: 0, target: 100, unit: "%", color: COLORS[0], display: "bar" });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.title.trim() || draft.target <= 0) return;
    onSave({ ...draft, title: draft.title.trim(), current: Math.max(0, draft.current), target: Math.max(1, draft.target) });
    onClose();
  }

  return (
    <form className="app-form" onSubmit={submit}>
      <label className="field wide"><span>任务名称</span><input autoFocus required maxLength={40} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="例如：读完专业书" /></label>
      <label className="field"><span>分类</span><input maxLength={16} value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} placeholder="学习" /></label>
      <label className="field"><span>单位</span><input maxLength={8} value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })} placeholder="页 / 次 / %" /></label>
      <label className="field"><span>当前数值</span><input type="number" min="0" step="any" required value={draft.current} onChange={(event) => setDraft({ ...draft, current: Number(event.target.value) })} /></label>
      <label className="field"><span>目标数值</span><input type="number" min="0.01" step="any" required value={draft.target} onChange={(event) => setDraft({ ...draft, target: Number(event.target.value) })} /></label>
      <fieldset className="field wide display-field"><legend>展示方式</legend><div className="segmented form-segmented">
        {(["bar", "ring", "number"] as TaskDisplay[]).map((mode) => <button key={mode} type="button" className={draft.display === mode ? "active" : ""} onClick={() => setDraft({ ...draft, display: mode })}>{mode === "bar" ? "进度条" : mode === "ring" ? "圆环" : "数字"}</button>)}
      </div></fieldset>
      <div className="field wide"><span className="field-label">强调色</span><ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} /></div>
      <div className="form-actions wide">
        {onDelete && <button type="button" className="danger-button" onClick={onDelete}>删除任务</button>}
        <span />
        <button type="button" className="secondary-button" onClick={onClose}>取消</button>
        <button type="submit" className="primary-button">{task ? "保存修改" : "创建任务"}</button>
      </div>
    </form>
  );
}

function DeadlineForm({ deadline, onSave, onClose, onDelete }: { deadline?: Deadline; onSave: (deadline: Deadline) => void; onClose: () => void; onDelete?: () => void }) {
  const [draft, setDraft] = useState<Deadline>(deadline ?? { id: uid(), title: "", category: "课程", date: dateOffset(1), color: COLORS[1], note: "" });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.title.trim() || !draft.date) return;
    onSave({ ...draft, title: draft.title.trim() });
    onClose();
  }

  return (
    <form className="app-form" onSubmit={submit}>
      <label className="field wide"><span>DDL 名称</span><input autoFocus required maxLength={40} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="例如：课程论文终稿" /></label>
      <label className="field"><span>日期与时间</span><input type="datetime-local" required value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label>
      <label className="field"><span>分类</span><input maxLength={16} value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} placeholder="课程 / 考试 / 工作" /></label>
      <label className="field wide"><span>备注（可选）</span><textarea rows={3} maxLength={100} value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} placeholder="提交要求、地点或提醒事项" /></label>
      <div className="field wide"><span className="field-label">强调色</span><ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} /></div>
      <div className="form-actions wide">
        {onDelete && <button type="button" className="danger-button" onClick={onDelete}>删除 DDL</button>}
        <span />
        <button type="button" className="secondary-button" onClick={onClose}>取消</button>
        <button type="submit" className="primary-button">{deadline ? "保存修改" : "添加 DDL"}</button>
      </div>
    </form>
  );
}

function splitRoadmapStages(value: string) {
  return value.split(/\s*(?:->|→|⇒|\n|，|,)\s*/)
    .map((stage) => stage.split(/\s*(?:\+|\||｜|＆)\s*/).map((step) => step.trim()).filter(Boolean))
    .filter((stage) => stage.length > 0);
}

function groupRoadmapSteps(roadmap: LearningRoadmap) {
  const groups = new Map<number, RoadmapStep[]>();
  roadmap.steps.forEach((step, index) => {
    const stage = step.stage ?? index;
    groups.set(stage, [...(groups.get(stage) ?? []), step]);
  });
  return Array.from(groups.entries()).sort(([a], [b]) => a - b).map(([, steps]) => steps);
}

function RoadmapForm({ roadmap, onSave, onClose, onDelete }: { roadmap?: LearningRoadmap; onSave: (roadmap: LearningRoadmap) => void; onClose: () => void; onDelete?: () => void }) {
  const [title, setTitle] = useState(roadmap?.title ?? "");
  const [path, setPath] = useState(roadmap ? groupRoadmapSteps(roadmap).map((stage) => stage.map((step) => step.title).join(" + ")).join(" -> ") : "");

  function submit(event: FormEvent) {
    event.preventDefault();
    const stages = splitRoadmapStages(path);
    if (!title.trim() || stages.length === 0) return;
    const steps = stages.flatMap((stage, stageIndex) => stage.map((stepTitle) => {
      const sameStep = roadmap?.steps.find((step) => step.title === stepTitle);
      return { id: sameStep?.id ?? uid(), title: stepTitle, done: sameStep?.done ?? false, stage: stageIndex };
    }));
    onSave({ id: roadmap?.id ?? uid(), title: title.trim(), steps });
    onClose();
  }

  return <form className="app-form" onSubmit={submit}>
    <label className="field wide"><span>路线名称</span><input autoFocus required maxLength={40} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：前端 Web 学习路线" /></label>
    <label className="field wide"><span>学习步骤与并行分支</span><textarea required rows={5} value={path} onChange={(event) => setPath(event.target.value)} placeholder="HTML / CSS -> JavaScript -> React + Vue -> 项目实战" /><small className="field-help">使用 → 或 -&gt; 进入下一阶段；使用 + 或 | 添加同阶段的并行分支。</small></label>
    <div className="roadmap-form-preview wide"><span>路线预览</span><div>{splitRoadmapStages(path).slice(0, 6).map((stage, index) => <span key={`${stage.join("+")}-${index}`}><b>{index + 1}</b>{stage.join(" + ")}</span>)}</div></div>
    <div className="form-actions wide">
      {onDelete && <button type="button" className="danger-button" onClick={onDelete}>删除路线</button>}
      <span />
      <button type="button" className="secondary-button" onClick={onClose}>取消</button>
      <button type="submit" className="primary-button">{roadmap ? "保存路线" : "创建路线"}</button>
    </div>
  </form>;
}

function RoadmapCard({ roadmap, onChange, onEdit }: { roadmap: LearningRoadmap; onChange: (roadmap: LearningRoadmap) => void; onEdit: () => void }) {
  const complete = roadmap.steps.filter((step) => step.done).length;
  const progress = roadmap.steps.length ? Math.round((complete / roadmap.steps.length) * 100) : 0;
  const stages = groupRoadmapSteps(roadmap);
  return <article className="roadmap-card">
    <header><div><span>LEARNING PATH</span><h2>{roadmap.title}</h2></div><div className="roadmap-card-actions"><strong>{progress}%</strong><button className="more-button" onClick={onEdit} aria-label={`编辑 ${roadmap.title}`}><AppIcon name="dots" /></button></div></header>
    <div className="roadmap-progress"><i style={{ width: `${progress}%` }} /></div>
    <div className="roadmap-meta"><span>{complete} / {roadmap.steps.length} 个学习节点已完成</span><b>{progress === 100 ? "路线已完成" : "同一阶段可并行学习"}</b></div>
    <div className="roadmap-steps">{stages.map((stage, stageIndex) => <div className="roadmap-stage" key={`stage-${stageIndex}`}><div className="roadmap-stage-label"><span>阶段 {stageIndex + 1}</span>{stage.length > 1 && <b>{stage.length} 个并行分支</b>}</div><div className="roadmap-branches">{stage.map((step) => <button key={step.id} className={step.done ? "done" : ""} aria-pressed={step.done} onClick={() => onChange({ ...roadmap, steps: roadmap.steps.map((item) => item.id === step.id ? { ...item, done: !item.done } : item) })}><span>{step.done ? "✓" : "○"}</span><strong>{step.title}</strong><small>{step.done ? "已学完" : "待学习"}</small></button>)}</div></div>)}</div>
  </article>;
}

function TaskVisual({ task, compact = false }: { task: Task; compact?: boolean }) {
  const value = percent(task);
  if (task.display === "ring") {
    return <div className={`progress-ring ${compact ? "small" : ""}`} style={{ background: `conic-gradient(${task.color} ${value}%, #edf0f5 ${value}% 100%)` }}><div><strong>{value}%</strong>{!compact && <span>完成</span>}</div></div>;
  }
  if (task.display === "number") {
    return <div className="number-progress"><strong style={{ color: task.color }}>{task.current}</strong><span>/ {task.target} {task.unit}</span><small>{value}%</small></div>;
  }
  return <div className="bar-visual"><div className="bar-copy"><strong>{task.current} <small>{task.unit}</small></strong><span>{value}%</span></div><div className="progress-track"><i style={{ width: `${value}%`, background: task.color }} /></div><div className="bar-target">目标 {task.target} {task.unit}</div></div>;
}

function TaskCard({ task, onChange, onEdit, condensed = false }: { task: Task; onChange: (task: Task) => void; onEdit: () => void; condensed?: boolean }) {
  const value = percent(task);
  const step = taskStep(task);
  const current = clamp(task.current, 0, task.target);
  return (
    <article className={`task-card ${condensed ? "condensed" : ""} ${value >= 100 ? "complete" : ""}`} style={{ "--task-color": task.color } as React.CSSProperties}>
      <div className="task-card-top"><span className="category-pill" style={{ color: task.color, background: `${task.color}14` }}>{task.category || "未分类"}</span><button className="more-button" onClick={onEdit} aria-label={`编辑 ${task.title}`}><AppIcon name="dots" /></button></div>
      <h3>{task.title}</h3>
      <TaskVisual task={task} />
      <div className="task-direct-editor" style={{ "--editor-color": task.color, "--editor-progress": `${value}%` } as React.CSSProperties}>
        <input className="task-progress-range" type="range" min="0" max={task.target} step={step} value={current} onChange={(event) => onChange({ ...task, current: Number(event.target.value) })} aria-label={`拖动调整${task.title}进度`} />
        <label><input type="number" min="0" max={task.target} step={step} value={current} onFocus={(event) => event.currentTarget.select()} onChange={(event) => onChange({ ...task, current: clamp(Number(event.target.value), 0, task.target) })} aria-label={`${task.title}当前进度`} /><span>/ {task.target} {task.unit}</span></label>
      </div>
      <div className="task-quick"><span>{value >= 100 ? "已完成，做得漂亮" : `还差 ${Math.max(task.target - task.current, 0)} ${task.unit}`}</span><div><button onClick={() => onChange({ ...task, current: Math.max(0, task.current - step) })} aria-label="减少进度">−</button><button onClick={() => onChange({ ...task, current: Math.min(task.target, task.current + step) })} aria-label="增加进度">＋</button></div></div>
    </article>
  );
}

function EmptyState({ type, onAdd }: { type: "task" | "deadline"; onAdd: () => void }) {
  return <div className="empty-state"><span>{type === "task" ? "◎" : "◇"}</span><h3>{type === "task" ? "还没有任务" : "日历还是空的"}</h3><p>{type === "task" ? "添加一个可量化的目标，从今天开始积累进度。" : "把下一个交付日期记下来，就不怕错过。"}</p><button className="primary-button" onClick={onAdd}><AppIcon name="plus" />{type === "task" ? "添加任务" : "添加 DDL"}</button></div>;
}

function DeadlineRow({ item, now, onEdit, compact = false }: { item: Deadline; now: Date; onEdit: () => void; compact?: boolean }) {
  const remaining = countdown(item.date, now);
  const date = new Date(item.date);
  return (
    <button className={`deadline-row ${remaining.urgent ? "urgent" : ""} ${remaining.overdue ? "overdue" : ""} ${compact ? "compact" : ""}`} onClick={onEdit}>
      <span className="date-tile" style={{ color: item.color, background: `${item.color}12` }}><b>{date.getDate()}</b><small>{date.toLocaleDateString("zh-CN", { month: "short" })}</small></span>
      <span className="deadline-copy"><span>{item.category}</span><strong>{item.title}</strong>{!compact && item.note && <small>{item.note}</small>}</span>
      <span className="countdown-copy"><small>{remaining.overdue ? "OVERDUE" : "剩余"}</small><strong>{remaining.label}</strong><em>{formatDeadlineDate(item.date)}</em></span>
    </button>
  );
}

function SummaryCards({ tasks, deadlines, now }: { tasks: Task[]; deadlines: Deadline[]; now: Date }) {
  const average = tasks.length ? Math.round(tasks.reduce((sum, item) => sum + percent(item), 0) / tasks.length) : 0;
  const complete = tasks.filter((task) => percent(task) >= 100).length;
  const future = deadlines.filter((item) => new Date(item.date).getTime() >= now.getTime()).sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const next = future[0];
  return <section className="summary-grid" aria-label="今日概览">
    <article className="summary-card primary-summary"><div><span>总体完成度</span><strong>{average}<small>%</small></strong><p>{tasks.length ? `${tasks.length} 个任务正在推进` : "添加第一个任务"}</p></div><div className="summary-ring" style={{ background: `conic-gradient(#fff ${average}%, rgba(255,255,255,.18) ${average}% 100%)` }}><i /></div></article>
    <article className="summary-card"><span className="summary-icon coral">⌁</span><div><span>最近 DDL</span><strong className="summary-text">{next ? countdown(next.date, now).label : "暂无"}</strong><p>{next?.title ?? "今天没有紧急事项"}</p></div></article>
    <article className="summary-card"><span className="summary-icon green">✓</span><div><span>已完成</span><strong>{complete}<small> / {tasks.length}</small></strong><p>{complete === tasks.length && tasks.length ? "本轮目标全部完成" : "每一步都算数"}</p></div></article>
  </section>;
}

function CalendarView({ deadlines, cursor, selectedKey, onCursor, onSelect, onEdit }: { deadlines: Deadline[]; cursor: Date; selectedKey: string; onCursor: (date: Date) => void; onSelect: (key: string) => void; onEdit: (item: Deadline) => void }) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, index) => { const date = new Date(start); date.setDate(start.getDate() + index); return date; });
  const selected = deadlines.filter((item) => dateKey(item.date) === selectedKey).sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const today = dateKey(new Date());
  return <div className="calendar-layout">
    <section className="calendar-card">
      <header className="calendar-header"><div><span>MONTHLY VIEW</span><h2>{cursor.getFullYear()} 年 {cursor.getMonth() + 1} 月</h2></div><div><button onClick={() => onCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} aria-label="上个月">‹</button><button className="today-button" onClick={() => { const value = new Date(); onCursor(value); onSelect(dateKey(value)); }}>今天</button><button onClick={() => onCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} aria-label="下个月">›</button></div></header>
      <div className="calendar-weekdays">{["一", "二", "三", "四", "五", "六", "日"].map((day) => <span key={day}>周{day}</span>)}</div>
      <div className="calendar-grid">{cells.map((date) => {
        const key = dateKey(date);
        const events = deadlines.filter((item) => dateKey(item.date) === key);
        return <button key={key} className={`${date.getMonth() !== cursor.getMonth() ? "outside" : ""} ${key === selectedKey ? "selected" : ""} ${key === today ? "today" : ""} ${events.length ? "has-events" : ""}`} style={events[0] ? { "--event-color": events[0].color } as React.CSSProperties : undefined} onClick={() => onSelect(key)} aria-label={events.length ? `${date.getDate()} 日，${events.length} 个 DDL：${events.map((item) => item.title).join("、")}` : `${date.getDate()} 日，无 DDL`}><span>{date.getDate()}</span><i>{events.slice(0, 3).map((item) => <b key={item.id} style={{ background: item.color }} />)}</i>{events.length > 1 && <em>{events.length}</em>}{events[0] && <small>{events[0].title}</small>}</button>;
      })}</div>
    </section>
    <aside className="day-agenda"><div className="agenda-heading"><span>当天安排</span><h3>{new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" }).format(new Date(`${selectedKey}T12:00`))}</h3></div>{selected.length ? selected.map((item) => <button key={item.id} className="agenda-item" onClick={() => onEdit(item)} style={{ borderLeftColor: item.color }}><span>{new Date(item.date).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })}</span><strong>{item.title}</strong><small>{item.category}</small></button>) : <div className="agenda-empty"><span>○</span><p>这一天没有 DDL</p></div>}</aside>
  </div>;
}

function WidgetDDLCalendar({ deadlines, now }: { deadlines: Deadline[]; now: Date }) {
  const ordered = deadlines.slice().sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const upcoming = ordered.filter((item) => +new Date(item.date) >= now.getTime());
  const focus = upcoming[0] ? new Date(upcoming[0].date) : now;
  const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
  const monthEvents = deadlines.filter((item) => {
    const date = new Date(item.date);
    return date.getFullYear() === focus.getFullYear() && date.getMonth() === focus.getMonth();
  });

  return <div className="widget-calendar-popover" role="tooltip">
    <div className="widget-calendar-heading"><div><span>ALL DEADLINES</span><strong>{focus.getFullYear()} 年 {focus.getMonth() + 1} 月</strong></div><b>共 {deadlines.length} 项</b></div>
    <div className="widget-calendar-weekdays">{["一", "二", "三", "四", "五", "六", "日"].map((day) => <span key={day}>{day}</span>)}</div>
    <div className="widget-calendar-grid">{cells.map((date) => {
      const key = dateKey(date);
      const events = monthEvents.filter((item) => dateKey(item.date) === key);
      return <span key={key} className={`${date.getMonth() !== focus.getMonth() ? "outside" : ""} ${events.length ? "has-events" : ""}`} style={events[0] ? { "--event-color": events[0].color } as React.CSSProperties : undefined}><b>{date.getDate()}</b>{events.length > 0 && <i style={{ background: events[0].color }} />}{events.length > 1 && <em>{events.length}</em>}</span>;
    })}</div>
    <div className="widget-calendar-agenda">{ordered.slice(0, 5).map((item) => <div key={item.id}><i style={{ background: item.color }} /><strong>{item.title}</strong><span>{new Date(item.date).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}</span></div>)}{ordered.length > 5 && <small>还有 {ordered.length - 5} 项，可在主界面日历中查看</small>}</div>
  </div>;
}

function CompactWidget({ tasks, deadlines, now, onTaskChange, onAddTask, onAddDeadline, onExit }: { tasks: Task[]; deadlines: Deadline[]; now: Date; onTaskChange: (task: Task) => void; onAddTask: () => void; onAddDeadline: () => void; onExit?: () => void }) {
  const nextDeadlines = deadlines.slice().sort((a, b) => +new Date(a.date) - +new Date(b.date)).filter((item) => +new Date(item.date) > now.getTime()).slice(0, 2);
  const activeTasks = tasks.filter((item) => percent(item) < 100).slice(0, 3);
  return <main className="compact-widget">
    <header className="widget-header"><div className="mini-brand"><i><span /><span /><span /></i><div><strong>进度舱</strong><small>{formatFullDate(now)}</small></div></div>{onExit && <button onClick={onExit} aria-label="退出小组件模式">展开</button>}</header>
    <section className="widget-section"><div className="widget-section-title"><div><span>TASKS</span><h2>正在推进</h2></div><button onClick={onAddTask}><AppIcon name="plus" /></button></div><div className="widget-tasks">{activeTasks.length ? activeTasks.map((task) => {
      const step = taskStep(task);
      const current = clamp(task.current, 0, task.target);
      return <article key={task.id} style={{ "--widget-task-color": task.color, "--widget-task-percent": `${percent(task)}%` } as React.CSSProperties}>
        <div className="widget-task-copy"><strong>{task.title}</strong><span>目标 {task.target} {task.unit}</span></div>
        <label className="widget-value-editor"><input type="number" min="0" max={task.target} step={step} value={current} onFocus={(event) => event.currentTarget.select()} onChange={(event) => onTaskChange({ ...task, current: clamp(Number(event.target.value), 0, task.target) })} aria-label={`${task.title}当前进度`} /><span>/ {task.target} {task.unit}</span></label>
        <div className="widget-range-row"><input className="widget-progress-range" type="range" min="0" max={task.target} step={step} value={current} onChange={(event) => onTaskChange({ ...task, current: Number(event.target.value) })} aria-label={`拖动调整${task.title}进度`} /><b>{percent(task)}%</b></div>
      </article>;
    }) : <p className="widget-empty">当前任务都完成了</p>}</div></section>
    <section className="widget-section deadlines-widget"><div className="widget-section-title"><div className="widget-ddl-heading" tabIndex={0} aria-label="最近 DDL，悬停或聚焦查看全部 DDL 日历"><span>UPCOMING</span><h2>最近 DDL</h2><small>悬停查看全部日历</small><WidgetDDLCalendar deadlines={deadlines} now={now} /></div><button onClick={onAddDeadline}><AppIcon name="plus" /></button></div>{nextDeadlines.length ? nextDeadlines.map((item) => <div className="widget-deadline" key={item.id}><i style={{ background: item.color }} /><div><strong>{item.title}</strong><span>{formatDeadlineDate(item.date)}</span></div><b>{countdown(item.date, now).label}</b></div>) : <p className="widget-empty">近期没有 DDL</p>}</section>
    <footer><span>数据仅保存在这台设备</span><i /></footer>
  </main>;
}

export default function ProgressDock() {
  const [tasks, setTasks] = usePersistentState<Task[]>(STORAGE_TASKS, DEFAULT_TASKS);
  const [deadlines, setDeadlines] = usePersistentState<Deadline[]>(STORAGE_DEADLINES, DEFAULT_DEADLINES);
  const [roadmaps, setRoadmaps] = usePersistentState<LearningRoadmap[]>(STORAGE_ROADMAPS, DEFAULT_ROADMAPS);
  const [view, setView] = useState<View>("overview");
  const [deadlineView, setDeadlineView] = useState<DeadlineView>("calendar");
  const [taskModal, setTaskModal] = useState<Task | "new" | null>(null);
  const [deadlineModal, setDeadlineModal] = useState<Deadline | "new" | null>(null);
  const [roadmapModal, setRoadmapModal] = useState<LearningRoadmap | "new" | null>(null);
  const [now, setNow] = useState(new Date());
  const [calendarCursor, setCalendarCursor] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date()));
  const [compact, setCompact] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const dedicatedWidget = useRef(false);

  const sortedDeadlines = useMemo(() => deadlines.slice().sort((a, b) => +new Date(a.date) - +new Date(b.date)), [deadlines]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("widget") === "1") {
      dedicatedWidget.current = true;
      // The query parameter intentionally selects the dedicated compact window.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCompact(true);
    }
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    const install = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); };
    window.addEventListener("beforeinstallprompt", install);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    return () => { window.clearInterval(timer); window.removeEventListener("beforeinstallprompt", install); };
  }, []);

  function saveTask(task: Task) {
    setTasks((items) => items.some((item) => item.id === task.id) ? items.map((item) => item.id === task.id ? task : item) : [task, ...items]);
  }

  function saveDeadline(deadline: Deadline) {
    setDeadlines((items) => items.some((item) => item.id === deadline.id) ? items.map((item) => item.id === deadline.id ? deadline : item) : [...items, deadline]);
  }

  function saveRoadmap(roadmap: LearningRoadmap) {
    setRoadmaps((items) => items.some((item) => item.id === roadmap.id) ? items.map((item) => item.id === roadmap.id ? roadmap : item) : [roadmap, ...items]);
  }

  async function installApp() {
    if (installPrompt) {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
    } else {
      window.alert("在 Edge 或 Chrome 菜单中选择“应用 → 将此站点作为应用安装”，即可固定到桌面。");
    }
  }

  function openWidget() {
    const width = 410;
    const height = 690;
    const widgetWindow = window.open(`${window.location.origin}${window.location.pathname}?widget=1`, "progress-dock-widget", `popup=yes,width=${width},height=${height},resizable=yes`);
    if (!widgetWindow) {
      setCompact(true);
      return;
    }
    try {
      widgetWindow.moveTo(Math.max(0, window.screen.availWidth - width - 18), Math.max(0, window.screen.availHeight - height - 18));
    } catch {
      // The user can still position the normal desktop window manually.
    }
    widgetWindow.focus();
  }

  function exitWidget() {
    if (dedicatedWidget.current && window.opener && !window.opener.closed) {
      window.opener.focus();
      window.close();
      return;
    }
    window.history.replaceState({}, "", window.location.pathname);
    dedicatedWidget.current = false;
    setCompact(false);
  }

  const activeTask = taskModal && taskModal !== "new" ? taskModal : undefined;
  const activeDeadline = deadlineModal && deadlineModal !== "new" ? deadlineModal : undefined;
  const activeRoadmap = roadmapModal && roadmapModal !== "new" ? roadmapModal : undefined;
  const modalNodes = <>
    {taskModal && <Modal eyebrow="PROGRESS TRACKER" title={activeTask ? "编辑任务" : "添加任务"} onClose={() => setTaskModal(null)}><TaskForm task={activeTask} onSave={saveTask} onClose={() => setTaskModal(null)} onDelete={activeTask ? () => { setTasks((items) => items.filter((item) => item.id !== activeTask.id)); setTaskModal(null); } : undefined} /></Modal>}
    {deadlineModal && <Modal eyebrow="DEADLINE" title={activeDeadline ? "编辑 DDL" : "添加 DDL"} onClose={() => setDeadlineModal(null)}><DeadlineForm deadline={activeDeadline} onSave={saveDeadline} onClose={() => setDeadlineModal(null)} onDelete={activeDeadline ? () => { setDeadlines((items) => items.filter((item) => item.id !== activeDeadline.id)); setDeadlineModal(null); } : undefined} /></Modal>}
    {roadmapModal && <Modal eyebrow="LEARNING ROADMAP" title={activeRoadmap ? "编辑学习路线" : "创建学习路线"} onClose={() => setRoadmapModal(null)}><RoadmapForm roadmap={activeRoadmap} onSave={saveRoadmap} onClose={() => setRoadmapModal(null)} onDelete={activeRoadmap ? () => { setRoadmaps((items) => items.filter((item) => item.id !== activeRoadmap.id)); setRoadmapModal(null); } : undefined} /></Modal>}
  </>;

  if (compact) return <><div className="compact-page"><CompactWidget tasks={tasks} deadlines={sortedDeadlines} now={now} onTaskChange={saveTask} onAddTask={() => setTaskModal("new")} onAddDeadline={() => setDeadlineModal("new")} onExit={exitWidget} /></div>{modalNodes}</>;

  return <>
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><span /><span /><span /></div><div><strong>进度舱</strong><small>PROGRESS DOCK</small></div></div>
        <nav aria-label="主导航">
          <span>工作台</span>
          <button className={view === "overview" ? "active" : ""} onClick={() => setView("overview")}><AppIcon name="overview" /><b>今日总览</b></button>
          <button className={view === "tasks" ? "active" : ""} onClick={() => setView("tasks")}><AppIcon name="tasks" /><b>任务进度</b><em>{tasks.length}</em></button>
          <button className={view === "roadmap" ? "active" : ""} onClick={() => setView("roadmap")}><AppIcon name="roadmap" /><b>学习路线</b><em>{roadmaps.length}</em></button>
          <button className={view === "deadlines" ? "active" : ""} onClick={() => setView("deadlines")}><AppIcon name="calendar" /><b>DDL 日历</b><em>{deadlines.length}</em></button>
        </nav>
        <div className="sidebar-spacer" />
        <section className="widget-promo"><span className="widget-glyph"><AppIcon name="widget" /></span><strong>桌面小组件</strong><p>停靠桌面一角，切换应用时自然隐藏。</p><button onClick={openWidget}>打开小组件 <b>↗</b></button></section>
        <button className="install-button" onClick={installApp}><span>↓</span><div><strong>安装到桌面</strong><small>支持离线使用</small></div></button>
        <div className="local-status"><i /><span>数据仅保存在本机</span></div>
      </aside>

      <main className="main-content">
        <header className="topbar"><div><span>{formatFullDate(now)}</span><h1>{view === "overview" ? "今天，也向前一点。" : view === "tasks" ? "任务进度" : view === "roadmap" ? "学习路线" : "DDL 日历"}</h1></div><div className="topbar-actions"><button className="widget-button" onClick={openWidget}><AppIcon name="widget" />小组件</button><button className="primary-button" onClick={() => view === "deadlines" ? setDeadlineModal("new") : view === "roadmap" ? setRoadmapModal("new") : setTaskModal("new")}><AppIcon name="plus" />{view === "deadlines" ? "添加 DDL" : view === "roadmap" ? "新建路线" : "新建任务"}</button></div></header>

        {view === "overview" && <div className="view-content overview-view">
          <SummaryCards tasks={tasks} deadlines={deadlines} now={now} />
          <div className="dashboard-grid">
            <section className="panel progress-panel"><header className="section-header"><div><span>PROGRESS</span><h2>任务进度</h2></div><button onClick={() => setView("tasks")}>查看全部 <b>→</b></button></header>
              {tasks.length ? <div className="task-grid preview-grid">{tasks.slice(0, 3).map((task) => <TaskCard key={task.id} task={task} onChange={saveTask} onEdit={() => setTaskModal(task)} condensed />)}<button className="add-card" onClick={() => setTaskModal("new")}><AppIcon name="plus" /><strong>添加新任务</strong><span>设置数值与展示方式</span></button></div> : <EmptyState type="task" onAdd={() => setTaskModal("new")} />}
            </section>
            <section className="panel upcoming-panel"><header className="section-header"><div><span>UPCOMING</span><h2>临近 DDL</h2></div><button onClick={() => setView("deadlines")}>打开日历 <b>→</b></button></header>
              <div className="deadline-list">{sortedDeadlines.length ? sortedDeadlines.slice(0, 4).map((item) => <DeadlineRow key={item.id} item={item} now={now} onEdit={() => setDeadlineModal(item)} compact />) : <EmptyState type="deadline" onAdd={() => setDeadlineModal("new")} />}</div>
              <button className="add-deadline-row" onClick={() => setDeadlineModal("new")}><AppIcon name="plus" />添加一个 DDL</button>
            </section>
          </div>
        </div>}

        {view === "tasks" && <div className="view-content tasks-view"><div className="view-toolbar"><div><span>{tasks.filter((item) => percent(item) < 100).length} 个进行中</span><p>点击卡片右上角可以修改数值、目标或展示方式。</p></div><div className="legend"><i style={{ background: COLORS[0] }} />进行中 <i className="complete-dot" />已完成</div></div>{tasks.length ? <div className="task-grid full-task-grid">{tasks.map((task) => <TaskCard key={task.id} task={task} onChange={saveTask} onEdit={() => setTaskModal(task)} />)}<button className="add-card tall" onClick={() => setTaskModal("new")}><AppIcon name="plus" /><strong>添加新任务</strong><span>设置当前值、目标和单位</span></button></div> : <EmptyState type="task" onAdd={() => setTaskModal("new")} />}</div>}

        {view === "roadmap" && <div className="view-content roadmap-view"><div className="view-toolbar roadmap-toolbar"><div><span>{roadmaps.length} 条学习路线</span><p>阶段之间按顺序推进，同一阶段可以建立多个并行学习分支。</p></div><button className="secondary-button" onClick={() => setRoadmapModal("new")}><AppIcon name="plus" />添加路线</button></div>{roadmaps.length ? <div className="roadmap-list">{roadmaps.map((roadmap) => <RoadmapCard key={roadmap.id} roadmap={roadmap} onChange={saveRoadmap} onEdit={() => setRoadmapModal(roadmap)} />)}<button className="roadmap-add-card" onClick={() => setRoadmapModal("new")}><AppIcon name="plus" /><strong>规划下一条学习路线</strong><span>使用 → 建阶段，使用 + 建并行分支</span></button></div> : <div className="empty-state"><span>↝</span><h3>还没有学习路线</h3><p>把想学习的内容按顺序串起来，完成一个就标记一个。</p><button className="primary-button" onClick={() => setRoadmapModal("new")}><AppIcon name="plus" />创建路线</button></div>}</div>}

        {view === "deadlines" && <div className="view-content deadlines-view"><div className="view-toolbar deadline-toolbar"><div className="segmented"><button className={deadlineView === "calendar" ? "active" : ""} onClick={() => setDeadlineView("calendar")}><AppIcon name="calendar" />月历</button><button className={deadlineView === "countdown" ? "active" : ""} onClick={() => setDeadlineView("countdown")}>◴ 倒计时</button></div><span>共 {deadlines.length} 个 DDL</span></div>{deadlineView === "calendar" ? <CalendarView deadlines={deadlines} cursor={calendarCursor} selectedKey={selectedDate} onCursor={setCalendarCursor} onSelect={setSelectedDate} onEdit={(item) => setDeadlineModal(item)} /> : <section className="countdown-panel"><header className="section-header"><div><span>COUNTDOWN</span><h2>所有倒计时</h2></div></header>{sortedDeadlines.length ? <div className="countdown-list">{sortedDeadlines.map((item) => <DeadlineRow key={item.id} item={item} now={now} onEdit={() => setDeadlineModal(item)} />)}</div> : <EmptyState type="deadline" onAdd={() => setDeadlineModal("new")} />}</section>}</div>}
      </main>
    </div>
    {modalNodes}
  </>;
}
