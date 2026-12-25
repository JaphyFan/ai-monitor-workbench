// Static artboards. All interactions belong to the design viewer, never to business controls.
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const icon = name => `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
const btn = (label, symbol='', cls='') => `<span class="btn ${cls}">${symbol?icon(symbol):''}${label}</span>`;
const selectBox = (label,symbol='',cls='') => btn(`${label}${icon('ChevronDown')}`,symbol,`select ${cls}`);
const statusTag = (text,tone='') => `<span class="tag ${tone}">${text}</span>`;
const platform = p => `<span class="platform">${logo(p)}${p}</span>`;
const block = (title,body,cls='') => `<section class="block ${cls}"><h3>${title}</h3>${body}</section>`;
const pairs = items => `<div class="pairs">${items.map(([k,v])=>`<div><small>${k}</small><span>${v}</span></div>`).join('')}</div>`;
const callout = (title,desc='',tone='blue') => `<div class="callout ${tone}">${icon(({red:'CircleAlert',yellow:'TriangleAlert',green:'CircleCheck'})[tone]||'Info')}<div><b>${title}</b>${desc?`<p>${desc}</p>`:''}</div></div>`;
const titleMark = `<div class="brand"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke-linecap="round" stroke-width="4.2"><path d="M3 14v5M10 8v16M17 4v24" stroke="#75aaff"/><path d="M24 11v11M30 14v4" stroke="#fff"/></svg>AI 监测工作台</div>`;
const dates = ['2026-10-10','2026-10-11','2026-10-12','2026-10-13'];
const emptyState = (symbol,title,copy,action='',style='') => `<div class="empty ${style}">${icon(symbol)}<h3>${title}</h3><p>${copy}</p>${action}</div>`;
const causeLabels=['任务缺失','采集失败','分析失败','排队超时','执行卡住','缺少结果','引用不匹配'];
// counts = near deadline, overdue, resolved historical alerts. Recovery is a separate classification.
const recoveryCount=set=>set.causes.reduce((sum,n)=>sum+n,0);
const defaultSet = {
  stages:[144,132,126,118,101,100], counts:[11,33,5], causes:[12,8,8,6,6,3,1], platforms:[['Perplexity',48,39,28,21],['ChatGPT',48,30,20,14],['Gemini',48,31,20,13]]
};
const sets = {
  scope:{stages:[12,11,10,9,8,7],counts:[0,5,0],causes:[1,1,1,1,0,0,1],platforms:[['Gemini',4,3,3,2],['Perplexity',4,4,2,1],['ChatGPT',4,0,0,0]],asset:'B002',day:dates[0]},
  zero:{stages:[1,0,0,0,0,0],counts:[0,1,0],causes:[1],platforms:[['ChatGPT',1,0,0,0]],asset:'P001',day:dates[0],single:true},
  synced:{stages:[12,11,10,10,9,9],counts:[0,3,2],causes:[1,0,1,1],platforms:[['Gemini',4,4,4,2],['ChatGPT',4,1,1,0],['Perplexity',4,4,2,1]],asset:'B002',day:dates[0]},
  waiting:{stages:[1,0,0,0,0,0],counts:[0,0,0],causes:[],platforms:[['ChatGPT',1,0,0,0]],asset:'P001',day:dates[3],single:true},
  clear:{stages:[1,1,1,1,1,1],counts:[0,0,0],causes:[],platforms:[['ChatGPT',1,1,1,0]],asset:'P001',day:dates[3],single:true}
};
const pickerIds=['picker','pickSearch','pickLoad','pickError','pickMore','pickNone'];
const assetsList=Object.entries(assets);
const objectLabel = a=>a?esc(assets[a][0]):'全部监测对象';
// Links move between fixed artboards, without dispatching product actions.
const jump=(id,label,cls='')=>id?`<a class="frameLink ${cls}" href="#${id}"${cls==='closeFrame'?' aria-label="关闭"':''}>${label}</a>`:`<span class="${cls}">${label}</span>`;
const sections={overview:'监测总览',tasks:'任务监测'};
function sectionTargets(set){
  if(set===sets.scope)return ['homeScope','scope'];
  if(set===sets.zero)return ['homeZero','zero'];
  if(set===defaultSet)return Object.keys(sections);
  return [];
}
function masthead(set=defaultSet,active='overview',demo=false,checked=false) {
  const initial=active==='start',targets=checked?['homeChecked','inspected']:sectionTargets(set);
  const tabs=Object.entries(sections).map(([id,name],i)=>jump(id===active?'':targets[i],name,id===active?'active':'')).join('');
  return `<div class="mast"><div class="mastInner">${titleMark}
    ${initial?'':`<div class="sectionNav">${tabs}</div>`}
    <div class="mastActions">${initial?'':jump('import',btn('数据导入','Database','bare'))}${jump('sources',btn('监测配置','Settings2','bare'))}${demo?btn('演示设置','SlidersHorizontal','bare demoBtn'):''}</div></div></div>`;
}
function objectPicker(id) {
  const query=id==='pickSearch'?'电池':id==='pickNone'?'投影仪':'';
  const unavailable={
    pickLoad:emptyState('LoaderCircle','正在读取监测对象','加载完成前保留当前范围。'),
    pickError:emptyState('CloudOff','监测对象加载失败','已保留原有选择。',btn('重新加载','RefreshCw')),
    pickNone:emptyState('SearchX','没有找到「投影仪」','可按名称或对象编号查找。',btn('清空搜索'))
  };
  const groups = assetsList.filter(([key,[,parent]])=>key===parent&&(!query||key==='B002'));
  const result=groups.map(([key,[name]])=>{
    const children=assetsList.filter(([id,[,parent]])=>id!==key&&parent===key);
    const open=key===(query?'B002':'B001');
    return `<div class="groupRow">${icon(open?'ChevronDown':'ChevronRight')}<b>${esc(name)}</b><small>${key}</small><small>${children.length} 个产品</small></div>
      ${open?children.map(([k,[t]])=>`<div class="childRow"><span>${esc(t)}</span><small>${k}</small></div>`).join(''):''}`;
  }).join('');
  return `<section class="picker" aria-label="选择监测对象">
    ${btn(query?query+icon('X'):'搜索品牌、产品或编号','Search','search focused '+(query?'filled':''))}
    ${unavailable[id]||`<div class="pickRows">${query?'':`<div class="selectedRow">${icon('Layers3')}全部监测对象${icon('Check')}</div>`}
      ${result}</div><div class="pickHint">${id==='pickMore'?`${icon('LoaderCircle')} 正在加载更多品牌…`:'选择品牌将包含旗下产品'}</div>`}</section>`;
}
const pct = (a,b) => b?Number((a/b*100).toFixed(2))+'%':'—';
function scopeTools(set,id) {
  const title=set.lost?'原对象不可用':objectLabel(set.asset);
  const object=selectBox(`<span>${title}</span>`,'Layers3','scopeControl');
  const menu=pickerIds.includes(id)?objectPicker(id):'';
  return `<div class="scopePicker">${object}${menu}</div>${selectBox(set.single?platform('ChatGPT'):'全部平台')}${selectBox(set.day?set.day+' 至 '+set.day:'全部业务日','CalendarDays')}${btn('重置','','textOnly')}`;
}
function scanButton(id,set){
  const busy=id==='scanning',disabled=busy||id==='offline';
  return jump(disabled||set!==defaultSet?'':'scanning',btn(busy?'巡检中':'运行巡检',busy?'LoaderCircle':'ScanLine',`auditBtn ${disabled?'disabled':'primary'}`));
}
function topbar(section,id,set,demo=false) {
  return `<header class="topbar"><div class="title"><h1>${sections[section]}</h1><small>${['homeLoading','homeError'].includes(id)?'':(demo?'模拟时点 ':'数据截至 ')+(id==='waiting'?'2026-10-13':'2026-10-15')+' 09:00'}</small></div>
    <div class="tools">${scopeTools(set,id)}${btn(section==='tasks'?'':'刷新','RefreshCw',section==='tasks'?'refresh':'')}
      ${section==='tasks'?scanButton(id,set):''}</div></header>`;
}
function platformComparison({stages,platforms}){
  const done=stages[5];
  return `<section class="comparison"><div class="panelHead"><h2>平台表现</h2><small>按提及率降序</small></div>
    <div class="barList"><div class="barRow colhead"><span>平台</span><span>有效 / 应有</span><span>提及 / 有效</span><span>提及率</span><span>推荐标记率</span></div>
    ${platforms.map(([p,n,d,m,recs])=>`<div class="barRow">${platform(p)}<span>${d} <em>/ ${n}</em></span><span>${d?`${m} <em>/ ${d}</em>`:'—'}</span>
      <div class="rate"><div class="track"><i style="width:${d?pct(m,d):'0'}"></i></div><b>${pct(m,d)}</b></div><span class="recScore"><b>${pct(recs,d)}</b>${d?`<em>${recs} / ${d}</em>`:''}</span></div>`).join('')}</div>
    ${done?'':'<small class="guide">暂无有效回答，暂不计算表现指标</small>'}
  </section>`;
}
function stagesPanel(set) {
  const {stages}=set;
  return `<section class="delivery"><div class="panelHead"><h2>任务交付进度</h2><span>完成率 <b>${pct(stages[5],stages[0])}</b></span></div>
    <div class="stages">${['应有','已调度','已执行','已采集','已分析','有效完成'].map((name,i)=>`<div><small>${name}</small><b>${stages[i]}</b>
      <span class="statTrack"><i style="width:${pct(stages[i],stages[0])}"></i></span></div>`).join('')}</div>
  </section>`;
}
const todoTarget=set=>set===defaultSet?'todo':set===sets.scope?'scopeTodo':set===sets.zero?'zero':'';
function taskSummary(set){
  const total=recoveryCount(set);
  const reasons=set.causes.map((n,i)=>n?jump(i===1&&set===defaultSet?'filtered':'',`${causeLabels[i]} <b>${n}</b>`):'').join('');
  return `<div class="metrics taskSummary">${stagesPanel(set)}
    <section><div class="panelHead"><h2>当前问题</h2>${jump(todoTarget(set),`待恢复 <b>${total}</b>${icon('ChevronRight')}`,'link')}</div>
      ${total?`<div class="causes">${reasons}</div>`:`<p class="noIssues">${set===sets.waiting?'尚未到交付日，任务正常等待。':'当前范围已全部交付。'}</p>`}
    </section></div>`;
}
function kpiStrip(set) {
  const {stages:[total,,,,,done]}=set;
  const tasks=sectionTargets(set)[1],todo=todoTarget(set);
  return `<div class="kpiStrip">
    ${jump(tasks,`<span>应有任务${icon('ChevronRight')}</span><strong>${total}</strong>`)}
    <div><span>有效完成</span><strong>${done}</strong></div>
    <div><span>完成率</span><div class="kpiProgress"><strong>${pct(done,total)}</strong><span class="statTrack"><i style="width:${pct(done,total)}"></i></span></div></div>
    ${jump(todo,`<span>待恢复${icon('ChevronRight')}</span><strong>${recoveryCount(set)}</strong>`,'openCount')}
  </div>`;
}
function exceptionBar(set,checked){
  const [near,late]=set.counts,full=set===defaultSet;
  const due=near?jump('near',`${icon('Clock3')}<b>${near} 项临近截止</b>10-15 12:00${icon('ChevronRight')}`,'urgent'):'';
  const overdue=late?jump(full?'overdue':todoTarget(set),`${icon('CircleAlert')}<b>${late} 项已逾期</b>${icon('ChevronRight')}`,'late'):'';
  const scan=checked?`上次巡检 10-15 09:00 ${jump('diff','报表差异 5 组'+icon('ChevronRight'),'link')}`:
    set.single?'单品无独立报表快照':`尚未巡检 ${jump(sectionTargets(set)[1],'前往巡检'+icon('ChevronRight'),'link')}`;
  return `<div class="exceptionBar">${due}${overdue}<div class="scanStatus">${scan}</div></div>`;
}
const homeIds=['overview','moreMetrics','homeChecked','checkedMetrics','homeScope','scopeMetrics','homeZero','homeLoading','homeError','analysisLoad','analysisError'];
function dashboard(id='overview',demo=false){
  const set=['homeScope','scopeMetrics'].includes(id)?sets.scope:id==='homeZero'?sets.zero:defaultSet;
  const checked=['homeChecked','checkedMetrics'].includes(id);
  const pending=id==='homeLoading',fail=id==='homeError';
  const content=pending||fail?`<div class="ledger">${pending?emptyState('LoaderCircle','正在汇总监测数据','正在核对任务和有效回答。'):emptyState('CloudOff','监测总览加载失败','已保留监测对象、平台和业务日期。',jump('overview',btn('重新加载','RefreshCw','primary')))}</div>`:
    `<div class="deliverySummary">${kpiStrip(set)}${exceptionBar(set,checked)}</div>${answerSummary(id,set,checked)}`;
  return `<div class="shell">${masthead(set,'overview',demo,checked)}<div class="workspace home">
    ${topbar('overview',id,set,demo)}${content}</div></div>`;
}
const nearIds=['nearDetail','nearCollect','nearTimeout'];
function taskRow([id,p,date,delivery,exec,n,reason,mentioned,hist],history,target) {
  const item=assets[id],del=delivery==='按时交付'?'green':delivery==='已逾期'?'red':delivery==='未到交付日'?'':'yellow';
  return `<div class="taskRow">
    <div class="subject"><b>${esc(item[0])}</b><small>${id}</small></div>
    ${jump(target,esc(item[2]),'question')}
    ${platform(p)}<span class="date">2026-${date}</span>
    <div class="deliveryState">${statusTag(delivery,del)}</div>
    <div class="execution">${exec}<small>${n} 次</small></div>
    <div class="outcome">${mentioned===null?`<span class="${reason==='正常等待'?'normal':''}">${({'分析失败':'模型超时','采集失败':'上游限流'})[reason]||reason}</span>`:`${mentioned?'已提及':'未提及'}`}${(history||hist==='曾恢复')&&hist&&hist!==reason?`<small>${hist}</small>`:''}</div>${icon('ChevronRight')}</div>`;
}
function list(id,set) {
  const history=id==='history', todo=['todo','scopeTodo','zero','inspected','diff','clear','near','overdue'].includes(id), tab=history?2:todo?1:0;
  const counts=[set.stages[0],recoveryCount(set),set.counts[2]];
  const rows=history?examples.history.filter(r=>r[7]!==null):id==='scopeTodo'?examples.scope.filter(r=>r[3]==='已逾期'):examples[id]||examples[todo?'todo':'overview'];
  const local={filtered:['采集失败',rows.length],near:['临近截止',set.counts[0]],overdue:['已逾期',set.counts[1]],scopeTodo:['已逾期',set.counts[1]]}[id];
  const total=local?local[1]:counts[tab],last=Math.ceil(total/10),pages=last<=5?Array.from({length:last},(_,i)=>i+1):[1,2,3,'…',last];
  const states={
    empty:emptyState('SearchX','没有符合条件的任务','在全部 144 项任务中找不到「蓝牙耳机」。',btn('清空搜索')),
    clear:emptyState('CircleCheck','当前范围没有待恢复任务','唯一的任务已按时交付。',btn('查看全部任务')),
    listError:emptyState('CloudOff','任务列表加载失败','已保留筛选条件和页码。',btn('重新加载','RefreshCw')),
    listLoad:`<div class="skeleton">${'<div></div>'.repeat(6)}<span>正在加载任务…</span></div>`
  };
  return `<section class="ledger"><div class="listHead"><h2>任务列表</h2>
    <div class="tabs">${['全部','待恢复','历史异常'].map((s,i)=>jump(tab===i?'':set===defaultSet?['tasks','todo','history'][i]:set===sets.scope?['scope','scopeTodo',''][i]:'',`${s} <b>${counts[i]}</b>`,tab===i?'current':'')).join('')}</div>
    <div class="listTools">${btn(id==='empty'?'蓝牙耳机'+icon('X'):'搜索对象、编号或提问','Search',`search ${id==='empty'?'filled':''}`)}${selectBox(local?local.join(' · '):'问题 / 交付状态','ListFilter',id==='filterMenu'?'focused':'')}${id==='filterMenu'?filterMenu():''}</div></div>
    <div class="taskRow colhead">${['监测对象','监测提问','平台','业务日','交付状态','最近执行','结果 / 原因'].map(s=>`<span>${s}</span>`).join('')}</div>
    ${states[id]||rows.map((r,i)=>taskRow(r,history,id==='near'?nearIds[i]:'')).join('')}
    ${states[id]?'':`<footer class="pagination"><small>共 ${total} 项，每页 10 项</small><div>${icon('ChevronLeft')}${pages.map(v=>`<span class="${v===1?'at':''}">${v}</span>`).join('')}${icon('ChevronRight')}</div></footer>`}</section>`;
}
function inspection(id) {
  if(id==='scanError')return `<div class="wideNote">${callout('巡检未完成','连接超时。上次成功于 10-15 08:45，未更新巡检结果。','red')}${jump('scanning',btn('重试巡检','RefreshCw'))}</div>`;
  if(id==='scanning')return `<div class="wideNote">${callout('正在核对 144 项任务','已检查 96 项。巡检覆盖当时可见的全部任务和报表。')}<b>96 / 144</b></div>`;
  if(id==='clear'||id==='zero')return `<div class="inspect inspectLine"><b>当前范围已巡检 1 项</b><span>待恢复 ${id==='clear'?0:1} 项</span><small>单品无独立快照</small><small>10-15 09:00</small></div>`;
  if(!['inspected','diff'].includes(id))return '';
  const diffs=[['曜星影像','Gemini','10','12',3,2,'75%','50%'],['伏能电池','Gemini','11','13',3,4,'100%','75%'],['伏能电池','Gemini','12','14',4,3,'91.67%','66.67%'],['宠行科技','ChatGPT','13','15',4,3,'100%','100%'],['伏能电池','Perplexity','13','15',4,3,'100%','100%']];
  const versus=(a,b)=>a===b?`${a}`:`<span>${a} ${icon('ArrowRight')} <b>${b}</b></span>`;
  return `<section class="inspect"><div class="inspectLine"><b>${icon('CircleCheck')} 已巡检 144 项</b><small>10-15 09:00</small>
    ${['待恢复 44 项','重复执行 8 项','证据不符 4 版','引用不匹配 2 版'].map(v=>`<span class="link">${v}</span>`).join('')}
    ${jump(id==='diff'?'inspected':'diff','报表差异 5 组'+icon(id==='diff'?'ChevronDown':'ChevronRight'),'link')}</div>
    ${id==='diff'?`<div class="diffs"><p>已核对 36 组快照。箭头由原报表指向重算结果，按报表导入时已有的计划和快照生成时生效的预置结果核对。</p>
    <div class="diffRow colhead"><span>品牌 / 平台</span><span>业务日</span><span>生成时间</span><span>应有数</span><span>有效完成数</span><span>目标提及率</span></div>
    ${diffs.map(([a,p,d,t,n,m,r,s])=>`<div class="diffRow"><b>${a} · ${p}</b><span>10-${d}</span><span>10-${t} 09:00</span><span>4</span><span>${versus(n,m)}</span><span>${versus(r,s)}</span></div>`).join('')}</div>`:''}</section>`;
}
function taskScreen(id='tasks') {
  const set=id==='scopeTodo'?sets.scope:sets[id]||defaultSet;
  const demo=id==='waiting';
  return `<div class="shell">${masthead(set,'tasks',demo,id==='inspected'||id==='diff')}<div class="workspace">
    ${topbar('tasks',id,set,demo)}${id==='offline'?`<div class="wideNote offline">${callout('连接已中断','以下为上次同步的数据。请先查询处理进度，避免重复提交。','yellow')}${btn('刷新状态','RefreshCw')}</div>`:''}
    ${id==='synced'?callout('2 项任务已恢复','有效完成从 7 项增至 9 项，仍有 3 项待恢复。','green'):''}${taskSummary(set)}${inspection(id)}${list(id,set)}</div></div>`;
}
const detailIds = {
  nearDetail:132,nearCollect:121,nearTimeout:122,
  noCitation:36,repairFail:5,evidence:9,invalid:9,missing:1,collection:5,stalled:7,running:15,citation:16,
  parse:4,absent:0,progress:17,queued:17,validate:17,verifyFailed:17,verifyDone:17,
  readOnly:9,unknown:17,repair:5,recovered:5,noLive:17,detailError:17,detailLoad:17
};
const phaseNames={queued:'排队中',progress:'解析中',validate:'校验中',repair:'补采中',unknown:'状态待确认'};
const issueText={
  repairFail:['补采失败','本次采集超时，未新增回答。确认操作已结束后可重试。'],
  missing:['任务缺失','已过巡检时间，尚无执行记录。补采后会自动解析。'],
  collection:['采集失败','上游限流，未取得有效回答。补采会创建新的采集记录。'],
  stalled:['排队超时','原尝试未执行。确认已超时，可重新调度。'],
  running:['执行卡住','原执行已失效，可重新调度。已保存的原文和尝试会保留。'],
  citation:['引用不匹配','V1 的引用无法在采集来源或原文中定位，尚无有效版本。'],
  parse:['分析失败','模型响应超时。可复用本次采集的原文重新解析。'],
  absent:['缺少分析结果','采集已完成，但没有可用的分析结果。'],
  invalid:['V1 证据不符','原文中找不到该证据。V2 已生效，任务只计一次。'],
  verifyFailed:['重新解析失败','模型响应超时，V1 仍然生效。可使用相同原文重试。'],
  verifyDone:['V2 已生效','本次复核通过，首次有效时间和完成数保持不变。','green'],
  noLive:['Live 暂不可用','未配置可用的模型服务。请联系管理员或明确选择 Mock。','yellow'],
  unknown:['操作状态待确认','连接已中断，重新连接后请先查询本次操作。','yellow'],
  readOnly:['正在回看 2026-10-12 09:00','此后还有处理记录。回到最新时点后可重新解析。','blue'],
  recovered:['补采成功','新增 1 条采集记录，解析通过。该任务已计入有效完成。','green']
};
function historyBlock(rec,id) {
  const action={repairFail:'补采超时 · 仍待恢复',verifyFailed:'模型超时 · V1 继续生效',verifyDone:'复核通过 · V2 生效',recovered:'补采并解析 · 已逾期 → 逾期恢复'};
  const state={completed:'已完成',analysis_failed:'分析失败',collection_failed:'采集失败',queued:'排队中',running:'执行中'};
  const entries=rec.attempts.slice().reverse().map(([a,s,q,f,err])=>[a,`${q} — ${f||'未结束'}`,`${state[s]}${err?' · '+err:''}`]);
  if(action[id]||phaseNames[id])entries.unshift(['本次处理','10-15 09:00',action[id]||phaseNames[id]]);
  if(id==='verifyDone')entries.splice(1,0,['上次复核','10-15 09:00','模型超时 · V1 继续生效']);
  return block(`执行历史 <small>${entries.length} 次</small>`,entries.length?entries.map(([a,t,s])=>`<div class="attempt"><code>${esc(a)}</code><small>${esc(t)}</small><span>${esc(s)}</span></div>`).join(''):'<p class="soft">暂无尝试记录</p>');
}
function detail(id) {
  const idx=detailIds[id],rec=records[idx],[a,p,d]=rec.key.split('|'),[name,,q,intent,type,scene]=assets[a];
  const repaired=id==='recovered', later=id==='verifyDone', bad=id==='invalid'||id==='citation', active=idx===9||later?2:idx===17||idx===36||repaired?1:0;
  const ver=id==='invalid'?1:active||1, first=repaired?'10-15 09:00':active?rec.results[active===2&&idx===9?1:0][1]:'—';
  const c=repaired?repairCapture:rec.captures[idx===9?ver-1:0];
  const mock=repaired?repairResult:later?reviewResult:null;
  // Neither Mock example contains a source link or a verification warning in the answer.
  const r=mock?[mock[0],mock[1],`回答提及${name}，未明确推荐。`,mock[3],[],mock[5],mock[6],[]]:rec.results[ver-1];
  const urgent=nearIds.includes(id);
  const delivery=repaired?'逾期恢复':active?'按时交付':urgent?'临近截止':'已逾期';
  const issue=issueText[urgent?(id==='nearCollect'?'collection':'parse'):id];
  const action=idx===7||idx===15?'重试任务':!c?'补采':'重新解析',phase=phaseNames[id];
  const header=`<div class="drawerHead"><h2>任务详情</h2>${urgent?jump('near',icon('X'),'closeFrame'):icon('X')}</div>`;
  if(['detailError','detailLoad'].includes(id))return `<div class="drawer">${header}${id==='detailError'?emptyState('CloudOff','暂时无法读取详情','关闭后仍可回到刚才的任务。',btn('重试','RefreshCw')):emptyState('LoaderCircle','正在读取任务详情','正在核对采集记录和分析版本。')}</div>`;
  const source=()=>`<div class="traceBody"><div class="traceMeta"><code>${esc(c[0])}</code><small>${esc(c[1])}</small></div>
    <div class="traceMeta"><span>${p==='ChatGPT'?'CON-001':p==='Gemini'?'CON-002':'CON-003'} · ${repaired?'离线补采':'离线回放'}</span><span>HTTP ${c[4]??'不适用'}</span></div>
    <p class="raw">${r&&c[3].includes(r[3])?esc(c[3]).replace(esc(r[3]),`<mark>${esc(r[3])}</mark>`):esc(c[3])}</p>
    <small>采集来源</small><div class="url">${esc(c[2])}</div></div>`;
  const result=()=>`<div class="traceBody"><div class="traceMeta"><span>V${ver} · ${later||repaired?'Mock':'预置'} · ${esc(r[1])}</span>${statusTag(bad?'未通过':'校验通过',bad?'red':'green')}</div>
    <div class="answerFlags">${pairs([['提及目标',r[5]?'是':'否'],['推荐标记',r[6]?'是':'否'],['需核验提示',r[7].length?'需人工核验':'无']])}</div>
    <small>分析摘要</small><p>${esc(r[2])}</p><small>原文证据</small><p class="${id==='invalid'?'invalidText':'evidenceLink'}">${icon('Quote')}${esc(r[3])}</p>
    <small>分析引用</small><div class="url ${id==='citation'?'invalidText':''}">${r[4].length?r[4].map(url=>esc(url)+(url===c[2]?'（采集来源）':'')).join('<br>'):'无引用'}</div></div>`;
  return `<div class="drawer">${header}<div class="drawerScroll">
    <div class="identity"><div class="line">${platform(p)}<span>${esc(name)}</span>${statusTag(delivery,repaired||urgent?'yellow':active?'green':'red')}</div><h2>${esc(q)}</h2>
    <div class="line"><code>${esc(rec.key)}</code>${icon('Copy')}</div>
    ${pairs([['业务日',d],['交付截止',urgent?'10-15 12:00':idx===36?'10-13 12:00':'10-12 12:00'],['首次有效',first],['生效版本',active?'V'+active:'—']])}
    <small>${esc(intent)} · ${esc(type)} · ${esc(scene)}</small></div>
    ${issue?callout(issue[0],issue[1],issue[2]||'red'):''}
    ${phase&&id!=='unknown'?callout(phase,'关闭详情后仍将继续处理。')+steps(id==='repair'?['排队','补采','解析','校验']:['排队','解析','校验'],({queued:0,progress:1,validate:2,repair:1})[id]):''}
    <div class="versions"><h3>回答与分析</h3>${r?`<div class="versionStrip">${active===2?`<span class="${ver===1?'isSelected':''}">V1 · ${idx===9?'证据不符':'已替代'}</span>`:''}<span class="${ver===(active||1)?'isSelected':''}">V${active||1} · ${active?'生效':'未通过'}</span></div>`:''}</div>
    ${c?`<div class="trace"><section><h4>采集原文</h4>${source()}</section><section><h4>结构化分析</h4>${r?result():`<p class="soft">尚无分析结果</p>`}</section></div>`:
      `<div class="noCapture">${pairs([['采集编号','—'],['采集时间','—'],['HTTP','—']])}<p>暂无采集回答，无法进行分析。</p></div>`}
    ${historyBlock(rec,id)}</div>
    <div class="foot"><span>${c&&action==='重新解析'?`解析对象 <code>${esc(c[0])}</code>`:'保留原始尝试和失败记录'}</span><div class="actions">
    ${id==='unknown'?btn('查询操作状态','RefreshCw','primary'):id==='readOnly'?btn('回看中，暂不可操作','','disabled'):
      `${action==='重新解析'?selectBox(id==='noLive'?'Live':'Mock','',phase?'disabled':''):''}${btn(phase||action,phase?'LoaderCircle':'',phase||id==='noLive'?'disabled':'primary')}`}</div></div>
  </div>`;
}
function steps(names,active,failed=false) {
  return `<div class="steps">${names.map((s,i)=>`<div class="${i<active?'done':active===i?failed?'failed':'here':''}">${icon(i<active?'CircleCheck':i===active?failed?'CircleAlert':'LoaderCircle':'Clock3')}${s}</div>`).join('')}</div>`;
}
const configIds=['sources','objects'];
function config(id,back='overview') {
  const objects=id==='objects',sources=[['CON-001','ChatGPT',30],['CON-002','Gemini',30],['CON-003','Perplexity',20]];
  const head=objects?['监测对象','所属品牌','意图与场景','监测提问']:['数据源','回放方式与地址','调用限额','状态'];
  return `<div class="modal config ${objects?'objects':''}"><div class="drawerHead"><h2>监测配置</h2>${jump(back,icon('X'),'closeFrame')}</div>
    <div class="configHead"><div class="tabs">${jump(objects?'sources':'','采集数据源 <b>3</b>',objects?'':'current')}${jump(objects?'':'objects',`监测对象与提问 <b>${assetsList.length}</b>`,objects?'current':'')}</div>${objects?btn('搜索对象、编号或提问','Search','search'):statusTag('只读')}</div>
    <div class="configRow colhead">${head.map(t=>`<span>${t}</span>`).join('')}</div>
    ${objects?Object.entries(assets).map(([id,[name,brand,q,code,type,scene]])=>`<div class="configRow">
      <div><b>${esc(name)}</b><small>${id} · ${id===brand?'品牌':'产品'}</small></div><span>${esc(assets[brand][0])}</span>
      <div>${esc(code)} · ${esc(type)}<small>${esc(scene)}</small></div><span>${esc(q)}</span></div>`).join(''):
      sources.map(([no,p,n])=>`<div class="configRow"><div>${platform(p)}<small>${no}</small></div><div>离线回放<small>fixture://${p.toLowerCase()}</small></div><span>${n} 次 / 分钟</span>${statusTag('已启用','green')}</div>`).join('')}
    <div class="foot"><small>${objects?'展示原始数据包的所有品牌和产品，不受筛选影响。':'调用限额仅供参考。离线回放不会访问实际平台。'}</small>${jump(back,btn('关闭'))}</div></div>`;
}
function settings(id) {
  const [title,copy,n]=serviceCopy[id]||serviceCopy.service;
  return `<div class="modal settings"><div class="drawerHead"><h2>演示设置</h2>${icon('X')}</div><div class="prefs">
    <div class="switchLine"><div><b>模拟业务时点</b><small>所有标签页共用</small></div>${selectBox('2026-10-15 09:00')}</div>
    <div class="switchLine"><div><b>服务状态</b><small>${title} ${n?statusTag('Mock · 本地模拟','blue'):''}</small><small>${copy}${n?' '+n+' 项':''}</small></div>${btn('刷新状态','RefreshCw',id==='serviceLoad'?'disabled':'textOnly')}</div></div>
    <div class="foot">${btn('完成','','primary')}</div></div>`;
}
const stepIndex={start:-1,read:0,plan:1,attach:2,planError:1,importError:2};
function start(id) {
  const step=stepIndex[id],error=id.endsWith('Error'),busy=step>=0&&!error;
  return `<div class="before">${masthead({},'start',true)}
    <div class="intro"><div class="introBody"><h1>${error?'未能加载测试数据':busy?'正在加载测试数据':'加载监测计划'}</h1>
      <p>2026 年 10 月 10 日至 13 日 · 离线样本</p>
      <div class="plan">${[['监测对象',12],['采集平台',3],['业务日',4],['预计任务',144]].map(([s,n])=>`<div><small>${s}</small><strong>${n}</strong></div>`).join('')}</div>
      ${pairs([['监测品牌','曜星影像、伏能电池、宠行科技'],['平台',['ChatGPT','Gemini','Perplexity'].map(platform).join('')]])}
      ${step>=0?steps(['读取配置','生成并核对计划','关联历史'],step,error):''}
      ${error?id==='planError'?callout('计划核对失败','P001 · ChatGPT · 10-10 的提问与应有清单不一致。请修正来源后重试。','red'):callout('无法关联执行记录','ATT-0010-01 未匹配到对应的任务。请检查业务键后重试。','red'):''}
    </div><div class="foot"><small>${busy?'正在处理，请勿重复提交。':'平台回答来自本地数据包，不会向外部平台发送请求。'}</small>
      ${btn(error?'重试加载':busy?'加载中':'加载测试数据',busy?'LoaderCircle':error?'RefreshCw':'Database',busy?'disabled':'primary')}</div></div></div>`;
}
const serviceCopy={
  service:['业务服务已连接','排队及执行中','7'],serviceZero:['业务服务已连接','排队及执行中','0'],
  serviceLoad:['正在连接业务服务','正在读取解析队列…'],unavailable:['业务服务不可用','请检查本地业务服务和数据库是否已启动，然后刷新状态。','', 'CloudOff'],
};
const systemCopy={
  pageError:['工作台加载失败','暂时无法显示此页面，请重新加载。','','CircleAlert'],notFound:['找不到这个页面','请检查访问地址，或返回工作台。','','SearchX']
};
function system(id) {
  const [title,copy,,symbol]=systemCopy[id],home=id==='notFound';
  return `<div class="before"><div class="systemBar">${titleMark}</div><div class="systemPanel">
    ${icon(symbol)}<h1>${title}</h1><p>${copy}</p>
    <div class="actions">${btn(home?'返回工作台':'重新加载',home?'ArrowLeft':'RefreshCw','primary')}</div>
    </div></div>`;
}
function components(id) {
  const controls=id==='controls';
  const rows=controls?[
    ['主按钮',['默认','悬停','按下','键盘聚焦','处理中','禁用'].map((s,i)=>`<div>${btn(i===4?'巡检中':'运行巡检',i===4?'LoaderCircle':'ScanLine','primary '+['','hover','pressed','focused','disabled','disabled'][i])}<small>${s}</small></div>`).join('')],
    ['列表控件',btn('搜索对象、编号或提问','Search','search')+btn('P007'+icon('X'),'Search','search filled focused')+selectBox('问题 / 交付状态','ListFilter')],
    ['输入校验',`<div>${selectBox('2026-10-16 09:00','CalendarDays','invalidField')}<small class="invalidText">请选择可回看的业务时点</small></div>${selectBox('全部平台','','disabled')}`],
    ['次要操作',btn('重试','RefreshCw')+btn('重置','','textOnly')+btn('关闭')+btn('','X')],
    ['开关与选择',`<i class="switch"></i><i class="switch on"></i><div class="versionStrip"><span>V1 · 已替代</span><span class="isSelected">V2 · 生效</span></div>`],
    ['分页与标签',`<div class="tabs"><span class="current">全部 <b>144</b></span><span>待恢复 <b>44</b></span><span>历史异常 <b>5</b></span></div>`]
  ]:[
    ['交付状态',[['未到交付日',''],['临近截止','yellow'],['已逾期','red'],['按时交付','green'],['逾期恢复','yellow']].map(x=>statusTag(...x)).join('')],
    ['结果与来源',statusTag('预置')+statusTag('Mock','blue')+statusTag('Live','blue')+statusTag('未通过','red')+statusTag('校验通过','green')+statusTag('曾恢复','blue')],
    ['操作进度',steps(['排队','补采','解析','校验'],2)],
    ['信息',callout('正在核对操作状态','查询完成前无法重复提交。')],
    ['成功',callout('已复制业务键','','green')],
    ['注意',callout('已有后续记录','当前时点只读，可切换到最新时点继续操作。','yellow')],
    ['失败',callout('证据不符','找不到原文片段，请核对所选版本。','red')+btn('重新解析')]
  ];
  return `<div class="library"><h1>${controls?'操作与输入':'状态与反馈'}</h1><div class="specimen">${rows.map(([t,x])=>`<div class="sampleLine"><b>${t}</b><div>${x}</div></div>`).join('')}</div></div>`;
}
function draw(id,origin,configBack,asset) {
  if (questionIds.includes(id))return questionDrawer(id,origin,asset);
  if (homeIds.includes(id)||pickerIds.includes(id))return dashboard(id);
  if (drawerIds.includes(id))return metricDrawer(id,origin);
  if (['objectLost','objectEmpty'].includes(id))return noObjects(id);
  if (importIds.includes(id))return importSummary(id,origin);
  if (id in stepIndex)return start(id);
  if (id in systemCopy)return system(id);
  if (id==='controls'||id==='feedback')return components(id);
  const task=id in detailIds,cfg=configIds.includes(id),demo=id in serviceCopy||id==='settings';
  if(!task&&!cfg&&!demo)return taskScreen(id);
  const content=task?detail(id):cfg?config(id,configBack||origin):settings(id);
  const base=task&&['evidence','invalid'].includes(id)?'history':task&&['missing','collection','citation','parse','absent','stalled','running','repair'].includes(id)?'todo':'tasks';
  return `<div class="overlay ${task?'side':'center'}"><div class="backdrop">${task?taskScreen(nearIds.includes(id)?'near':base):cfg&&origin?draw(origin):dashboard('overview',demo)}</div>${content}</div>`;
}
function noObjects(id){
  const lost=id==='objectLost';
  return `<div class="shell">${masthead({lost})}<div class="workspace">${topbar('overview',id,{lost})}
    <div class="ledger">${lost?emptyState('TriangleAlert','原监测对象已不可用','对象列表已更新。请重新选择范围后查看任务。',btn('重新选择对象','Layers3','primary')):emptyState('Boxes','还没有监测对象','导入含品牌、产品和提问的数据包后即可开始监测。',jump('import',btn('数据导入','Database','primary')))}</div></div></div>`;
}
function filterMenu(){
  return `<div class="filterMenu"><div class="selectedRow">全部条件 ${icon('Check')}</div><div class="soft">当前问题</div>${causeLabels.map((v,i)=>`<div>${v}<small>${defaultSet.causes[i]}</small></div>`).join('')}<div class="soft">历史告警</div><div>重复执行<small>8</small></div><div>证据不符<small>4</small></div><div>引用不匹配<small>2</small></div><div class="soft">交付状态</div><div>按时交付<small>100</small></div><div>临近截止<small>11</small></div><div>已逾期<small>33</small></div></div>`;
}
const importIds=['import','importBusy','importDone','importFailed'];
function importSummary(id,origin='overview'){
  const busy=id==='importBusy',ok=id==='importDone',failed=id==='importFailed';
  const message=ok?callout('导入完成','已核对 144 项计划，其中 12 项暂无执行记录。','green'):
    failed?callout('核对未通过','P001 · ChatGPT · 2026-10-10 的提问与计划不一致。请修正来源后重新核对。','red'):
    busy?steps(['读取配置','核对计划','关联历史'],1):
    callout('将导入完整离线数据包','当前监测对象、平台和日期筛选不影响导入范围。');
  const actions=ok?jump(origin,btn('完成','Check','primary')):busy?btn('正在核对','LoaderCircle','disabled'):
    jump(origin,btn('取消'))+jump('importBusy',btn(failed?'重新核对':'核对并导入',failed?'RefreshCw':'Database','primary'));
  return `<div class="overlay center"><div class="backdrop">${draw(origin)}</div>
    <section class="modal importDialog" role="dialog" aria-modal="true" aria-label="数据导入">
      <div class="drawerHead"><h2>数据导入</h2>${jump(origin,icon('X'),'closeFrame')}</div>
      <div class="importBody">${message}
        <div class="packTitle"><h3>${icon('Database')} seed_all.json</h3><small>离线回放 · 2026-10-10 至 2026-10-13</small></div>
        <div class="plan">${[['启用对象',12],['启用平台',3],['业务日',4],[ok?'已核对任务':'预计任务',144]].map(([s,n])=>`<div><small>${s}</small><strong>${n}</strong></div>`).join('')}</div>
        <h3>${ok?'关联结果':'数据包内容'}</h3>
        ${pairs([['执行尝试','140 次'],['采集回答','123 条'],['预置分析','106 条'],['报表快照','36 组'],['补采样本','43 条']])}
        <div class="packScope">3 个品牌，9 个产品，12 个提问${jump('objects','查看配置'+icon('ChevronRight'),'link')}</div>
      </div>
      <div class="foot"><small>${busy?'关闭后导入会继续，重新打开可查看进度。':'重复导入保留采集记录、解析版本和恢复进度。'}</small><div class="actions">${actions}</div></div>
    </section></div>`;
}
// Values in each row are ordered by effective count, mention, recommendation,
// mentioned + recommended, flagged, cited and matched official domain.
const allStats = {
  sums:[100,68,48,48,15,76,53],
  breakdown:[['Perplexity',39,28,21,21,7,30,20],['ChatGPT',30,20,14,14,4,22,15],['Gemini',31,20,13,13,4,24,18]],
  sources:[['reviewhub.example',23],['voltica.example',19],['aurecam.example',18],['pawtrail.example',16]]
};
const brandStats = {
  sums:[7,5,3,3,1,6,4],
  breakdown:[['Gemini',3,3,2,2,0,3,2],['Perplexity',4,2,1,1,1,3,2],['ChatGPT',0,0,0,0,0,0,0]],
  sources:[['voltica.example',4],['reviewhub.example',2]]
};
const metricNames=['提及率','推荐标记率','提及后推荐标记率','分析引用覆盖率','官网来源覆盖率','需核验回答占比'];
const metricRules=[
  '提及目标的有效回答数 ÷ 全部有效回答数',
  '生效分析标记为推荐的回答数 ÷ 全部有效回答数。标记不一定代表原文明示推荐。',
  '同时提及目标且标记为推荐的有效回答数 ÷ 提及目标的有效回答数',
  '生效分析含至少一条合规引用的回答数 ÷ 全部有效回答数。引用可来自采集地址，原文未必包含该链接。',
  '分析引用含目标官网来源的有效回答数 ÷ 全部有效回答数。按任务目标的官网主机名精确匹配，无需提及目标或在正文中列出链接。',
  '生效分析标记为需人工核验的回答数 ÷ 全部有效回答数。按整条回答统计，提示可能涉及通用场景或其他对象，不代表产品有缺陷。'
];
const domainRule='分析引用含该域名的有效回答数 ÷ 含分析引用的有效回答数。同一域名每条回答只计一次，多个域名的占比之和可能超过 100%。';
function ratios([n,m,r,b,f,c,o]) {
  return [[m,n],[r,n],[b,m],[c,n],[o,n],[f,n]];
}
function trendPlot(){
  const dates=['10-10','10-11','10-12','10-13'],points=[[24,15,10],[28,18,14],[23,17,12],[25,18,12]];
  const X=i=>78+i*211,Y=v=>166-v*1.43;
  const series=(col,color)=>{
    const y=i=>Y(points[i][col]/points[i][0]*100);
    return `<polyline fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" points="${points.map((_,i)=>`${X(i)},${y(i)}`).join(' ')}"/>
      ${points.map(([n,m,r],i)=>`<circle cx="${X(i)}" cy="${y(i)}" r="4.5" fill="white" stroke="${color}" stroke-width="2.8"/><text class="directLabel" x="${X(i)}" y="${y(i)+(col===1?-14:25)}" fill="${color}">${pct(col===1?m:r,n)}</text>`).join('')}`;
  };
  const height=226;
  return `<svg class="trend" viewBox="0 0 770 ${height}" role="img" aria-label="四个业务日的提及率和推荐标记率">
      ${[0,25,50,75,100].map(v=>`<line x1="52" y1="${Y(v)}" x2="756" y2="${Y(v)}" stroke="#dde4ef" stroke-dasharray="${v?'4 4':'none'}"/><text x="39" y="${Y(v)+5}" text-anchor="end">${v}%</text>`).join('')}
      ${dates.map((d,i)=>`<text x="${X(i)}" y="${height-32}">${d}</text><text x="${X(i)}" y="${height-10}" class="sampleCount" font-size="12">有效 ${points[i][0]} 项</text>`).join('')}
      ${series(1,'#2358d8')}${series(2,'#087966')}
    </svg>`;
}
const metricIds=['mentionDetail','recommendDetail','conditionalDetail','coverageDetail','officialDetail','riskDetail'];
const drawerIds=['metricGuide','sourceDetail',...metricIds];
function metricBand(stats,expanded){
  const values=ratios(stats.sums);
  return `<div class="scoreBand ${expanded?'expanded':''}">${metricIds.slice(0,expanded?6:3).map((id,i)=>{
    const [n,d]=values[i];
    return jump(id,`<span>${metricNames[i]}${icon('ChevronRight')}</span><strong>${pct(n,d)}</strong>
      <small>${n} / ${d}${i===2?' 条提及回答':''}</small>`,'score');
  }).join('')}</div>`;
}
const questionIds=['questions','questionDetail'];
function questionTable(rows,compact=false){
  const head=compact?'<span>监测提问 / 对象</span>':'<span>监测提问</span><span>监测对象</span>';
  return `<div class="questionTable ${compact?'compact':''}">
    <div class="questionRow colhead">${head}<span>有效回答</span><span>未提及</span><span>提及未标记推荐</span></div>
    ${rows.map(({asset,valid,answers})=>{
      const [name,,question]=assets[asset],absent=answers.filter(a=>a[2]==='未提及').length;
      const label=compact?`<span><span class="promptName">${esc(question)}</span><small>${esc(name)}</small></span>`:
        `<span class="promptName">${esc(question)}</span><span>${esc(name)}</span>`;
      return jump('questionDetail/'+asset,`${label}<span>${valid}</span><b>${absent}</b><b>${answers.length-absent}</b>${icon('ChevronRight')}`,'questionRow');
    }).join('')}</div>`;
}
function questionPanel(brand,compact){
  const list=brand?scopeQuestionSamples:questionSamples;
  return `<section class="questionPanel"><div class="panelHead"><h2>值得关注的提问</h2>
    ${compact?'':'<small>按「未提及」与「提及未标记推荐」的合计次数降序排列</small>'}
    ${list.length>3?jump('questions',`查看全部 ${list.length} 条${icon('ChevronRight')}`,'link'):''}</div>
    ${questionTable(list.slice(0,3),compact)}</section>`;
}
function questionDrawer(id,base='overview',asset){
  const brand=['homeScope','scopeMetrics'].includes(base);
  const list=brand?scopeQuestionSamples:questionSamples;
  const current=list.find(row=>row.asset===asset)||list[0];
  const detail=id==='questionDetail',title=detail?'回答明细':'值得关注的提问';
  const {answers,valid}=current;
  const [name,,question]=assets[current.asset];
  const absent=answers.filter(a=>a[2]==='未提及').length;
  const context=brand?'伏能电池及旗下产品 · 10-10':'全部监测对象 · 全部业务日';
  const body=detail?`<div class="focusQuestion">
      <small>${esc(name)} · ${current.asset} · ${brand?'10-10':'全部业务日'}</small><h2>${esc(question)}</h2>
      <div>有效回答 <b>${valid}</b>　 未提及 <b>${absent}</b>　 提及未标记推荐 <b>${answers.length-absent}</b></div></div>
    <div class="panelHead focusHead"><h3>相关回答（${answers.length}）</h3><small>按业务日降序</small></div>
    ${answers.map(([date,p,state,no,excerpt],i)=>`<details class="focusAnswer" name="answer" ${i?'':'open'}>
      <summary><span>${date}</span>${platform(p)}<span>${state==='未提及'?'未提及':'提及未标记推荐'}</span><span>原文摘录 ${icon('ChevronDown')}</span></summary>
      <div><p>${esc(questionExcerpts[excerpt])}</p><small>采集编号　${esc(no)}</small></div></details>`).join('')}`:
    `<div class="panelHead focusHead"><h3>共 ${list.length} 个提问</h3><small>${context}</small></div>
      <p class="questionRule">按「未提及」与「提及未标记推荐」的合计次数降序排列，同一条有效回答只计一次。</p>
      ${questionTable(list,true)}`;
  return `<div class="overlay side"><div class="backdrop">${dashboard(base)}</div>
    <section class="drawer questionDrawer" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="drawerHead"><h2>${title}</h2>${jump(base,icon('X'),'closeFrame')}</div>
      <div class="drawerScroll">${body}</div>
      <div class="foot">${detail?jump('questions',icon('ArrowLeft')+'提问列表','link'):'<small>未标记推荐不代表负面评价，请结合提问意图判断。</small>'}${jump(base,btn('关闭'))}</div>
    </section></div>`;
}
function domains(stats){
  const cited=stats.sums[5];
  return `<section class="domainPanel"><div class="panelHead"><h2>引用来源</h2><small>以含分析引用的 ${cited} 条有效回答为分母，同一回答的同一域名只计一次</small></div>
    <div class="domainList">${stats.sources.map(([name,n])=>jump(name==='reviewhub.example'?'sourceDetail':'',
      `<span class="domainName">${name}</span><span class="statTrack"><i style="width:${pct(n,cited)}"></i></span><b>${pct(n,cited)}</b><small>${n} 条</small>`,'domainLine')).join('')}</div>
    </section>`;
}
function expandedPlatforms(set,stats){
  return `<section class="compareTable"><div class="panelHead"><h2>平台表现</h2><small>按提及率降序</small></div>
    <div class="comparisonRow colhead"><span>平台</span><span>有效 / 应有</span>${metricNames.map(name=>`<span>${name}</span>`).join('')}</div>
    ${stats.breakdown.map(([p,...ns])=>`<div class="comparisonRow">${platform(p)}<span>${ns[0]} / ${set.platforms.find(row=>row[0]===p)[1]}</span>
      ${ratios(ns).map(([n,d])=>`<div><b>${pct(n,d)}</b>${d?`<small>${n} / ${d}</small>`:''}</div>`).join('')}</div>`).join('')}
    </section>`;
}
function answerSummary(id,set,checked){
  if(!set.stages[5])return `<section class="ledger">${emptyState('ChartNoAxesCombined','暂无有效回答','当前任务还没有通过校验的结果，暂时无法计算表现指标。',jump('zero',btn('查看待恢复任务','ArrowRight','primary')))}</section>`;
  if(id==='analysisLoad'||id==='analysisError')return `<section class="ledger">${id==='analysisLoad'?
    emptyState('LoaderCircle','正在汇总回答表现','按平台与业务日分组。'):
    emptyState('CloudOff','回答表现加载失败','任务统计仍可查看。',jump('overview',btn('重新加载','RefreshCw')))}</section>`;
  const brand=set===sets.scope,stats=brand?brandStats:allStats;
  const expanded=['moreMetrics','scopeMetrics','checkedMetrics'].includes(id);
  const [less,more]=brand?['homeScope','scopeMetrics']:checked?['homeChecked','checkedMetrics']:['overview','moreMetrics'];
  const trend=brand?'':`<section class="homeTrend"><div class="panelHead"><h2>提及与推荐标记趋势</h2>
    <div class="plotKey"><span>提及率</span><span>推荐标记率</span></div></div>${trendPlot()}</section>`;
  const questions=questionPanel(brand,brand!==expanded);
  const comparison=expanded?expandedPlatforms(set,stats):platformComparison(set);
  const charts=(left,right)=>`<div class="charts">${left}${right}</div>`;
  const compact=brand?charts(comparison,questions):charts(trend,comparison)+questions;
  const full=brand?comparison+questions:charts(trend,questions)+comparison;
  return `<div class="report">
    <div class="reportHead"><h2>回答表现</h2><small>${brand?'单个业务日 · ':''}基于 ${stats.sums[0]} 条有效回答</small>
      ${jump('metricGuide',icon('Info')+'指标口径','link')}
      ${jump(expanded?less:more,(expanded?'收起指标':'更多指标')+icon('ChevronDown'),`link toggleMetrics ${expanded?'fold':''}`)}
    </div>
    ${metricBand(stats,expanded)}
    ${expanded?full:compact}
    </div>`;
}
function metricDrawer(id,origin){
  const index=metricIds.indexOf(id),source=id==='sourceDetail';
  const base=origin||(source||index>=3?'moreMetrics':'overview');
  const stats=base==='homeScope'||base==='scopeMetrics'?brandStats:allStats;
  const rules=id==='metricGuide';
  const title=rules?'指标口径':source?'reviewhub.example 的引用明细':metricNames[index]+'明细';
  const body=rules?
    callout(`当前范围有 ${stats.sums[0]} 条有效回答`,'每个对象、平台和业务日只取最新通过校验的结果。预置标记来自导入数据，Mock 按本地规则判断，Live 由模型判断。分母为零时显示「—」。')+
    metricNames.map((name,i)=>block(name,`<p>${metricRules[i]}</p><small>${ratios(stats.sums)[i].join(' / ')} = ${pct(...ratios(stats.sums)[i])}</small>`,'metricRule')).join('')+
    block('域名回答占比',`<p>${domainRule}</p>`):
    answerList(index,source,stats);
  return `<div class="overlay side"><div class="backdrop">${dashboard(base)}</div><div class="drawer">
    <div class="drawerHead"><h2>${title}</h2>${jump(base,icon('X'),'closeFrame')}</div>
    <div class="drawerScroll">${body}</div>
    <div class="foot"><span>${source?jump('coverageDetail',icon('ArrowLeft')+'分析引用覆盖率明细','link'):index===5?'核验提示可能涉及其他对象，请核对原文。':'仅统计当前范围的有效回答。'}</span>${jump(base,btn('关闭'))}</div></div></div>`;
}
function scopeAnswerRows(id){
  return scopeResults.flatMap(([asset,p,date,mentioned,recommended,domain,flagged])=>{
    const values={
      mentionDetail:mentioned?recommended:null,
      recommendDetail:recommended||null,
      conditionalDetail:mentioned&&recommended||null,
      coverageDetail:domain||null,
      officialDetail:domain==='voltica.example'?domain:null,
      riskDetail:flagged?'needs_verification':null,
      sourceDetail:domain==='reviewhub.example'?domain:null
    };
    return values[id]===null?[]:[[asset,p,date,values[id]]];
  });
}
function answerList(index,source,stats){
  const rows=stats===brandStats?scopeAnswerRows(source?'sourceDetail':metricIds[index]):
    source?sourceRows:[mentionRows,recommendedRows,recommendedRows,coverageRows,officialRows,riskRows][index];
  const [n,d]=source?[stats.sources.find(([name])=>name==='reviewhub.example')[1],stats.sums[5]]:ratios(stats.sums)[index];
  const rule=source?domainRule:metricRules[index];
  const last=Math.ceil(n/10),pages=last<=5?Array.from({length:last},(_,i)=>i+1):[1,2,3,'…',last];
  return `${callout(`${source?'域名回答占比':metricNames[index]} ${pct(n,d)}（${n} / ${d}）`,rule,index===5?'yellow':'blue')}
    ${index===3?domains(stats)+'<h3 class="citedAnswers">含分析引用的回答</h3>':''}
    ${rows.map(([a,p,date,value])=>`<div class="riskRow"><div><b>${esc(assets[a][0])}</b><small>${date} · ${p} · ${a}</small></div>
      <span>${typeof value==='boolean'?value?'已提及，已标记推荐':'已提及，未标记推荐':value==='needs_verification'?'需人工核验':esc(value)}</span>
      <span class="link">查看原文 ${icon('ChevronRight')}</span></div>`).join('')}
    <div class="pagination"><small>共 ${n} 项，每页 10 项</small><div>${icon('ChevronLeft')}${pages.map(p=>`<span class="${p===1?'at':''}">${p}</span>`).join('')}${icon('ChevronRight')}</div></div>`;
}
