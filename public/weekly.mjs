import {weeklyReview, reviewMarkdown} from '../core/review.mjs'
import {dayKey} from '../core/model.mjs'
import {ico} from './art.mjs'

const metrics=[['done','完成待办','#217a63'],['added','新增待办','#74b59a'],['notes','工作日志','#deb267'],['commits','Git 提交','#7b9fc3'],['handoffs','交接稿','#a596ca']]
const days=['周一','周二','周三','周四','周五','周六','周日']
const short=d=>d.slice(5).replace('-','/')
export function reviewOf(s) {
  const real=s.book.projects.filter(p=>!p.archived&&p.mode!=='demo')
  const includeDemo=!real.length&&!s.book.demoHidden
  return weeklyReview(s.book.projects,{offset:s.week||0,includeDemo})
}
export function reportOf(s){return reviewMarkdown(reviewOf(s))}
export function weekView(s,tools) {
  const {esc,btn,ib,projectIcon,empty}=tools
  const review=reviewOf(s),{totals,days:series,projects,revisit,warnings}=review
  const peak=Math.max(...series.map(d=>d.total),1)
  const week=s.week||0
  const labels=metrics.map(([key,title,color])=>`<div class="week-stat"><span><i style="background:${color}"></i>${title}</span><strong>${totals[key]}</strong></div>`).join('')
  const selected=series.find(d=>d.date===s.day)
  const chart=series.map((d,i)=>{
    const title=days[i]+' '+d.date+' · '+d.total+' 条'
    const stack=metrics.map(([key,title,color])=>d[key]?`<i title="${title} ${d[key]}" style="height:${100*d[key]/peak}%;background:${color}"></i>`:'').join('')
    return `<button class="day-bar ${d.date>dayKey()?'future':''}" data-act="weekDay" data-date="${d.date}" title="${title}" aria-label="${title}" aria-pressed="${selected===d}">
      <b>${d.date>dayKey()?'—':d.total}</b><span class="col-stack">${stack||'<i class="empty-bar"></i>'}</span><span class="bar-day">${days[i]}</span><small>${short(d.date)}</small>
    </button>`
  }).join('')
  const selectedLine=selected?`<strong>${selected.date}</strong> ${metrics.map(([k,label])=>'<span>'+label+' '+selected[k]+'</span>').join('')}`:
    `<span>共 ${totals.active} 个项目有记录，活跃 ${totals.days} 天。选择一天查看明细。</span>`
  function row(label,values){
    if(!values.length)return ''
    return `<div class="week-text"><b>${label}</b><div>${values.slice(0,5).map(v=>'<p>'+esc(v)+'</p>').join('')}${values.length>5?'<small>还有 '+(values.length-5)+' 项</small>':''}</div></div>`
  }
  const detail=projects.map(a=>{
    const p=s.book.projects.find(x=>x.id===a.id)
    const detail=metrics.filter(([k])=>a[k]).map(([k,label])=>`<span>${label} ${a[k]}</span>`).join('')
    return `<article class="week-project">
      <button class="week-project-title" data-act="project" data-pid="${p.id}">${projectIcon(p)}<strong>${esc(a.name)}</strong>${ico('upRight',15)}</button>
      <div class="week-detail">${detail}<span>当前未完成 ${a.pending}</span></div>
      ${row('已完成',a.completed)}${row('决定',a.decisions)}${row('当时的阻碍',a.blockers)}
      ${row('下一步',a.next?[a.next]:[])}
    </article>`
  }).join('')
  return `<div class="page-heading"><div><h1>周回顾</h1><p>${review.start} 至 ${review.end}　·　${!week?'本周':week===-1?'上周':-week+' 周前'}</p></div>
    <div class="week-switch">${ib('prevWeek','前一周','left',week<=-52?'disabled':'')}
    ${btn('thisWeek','回到本周','','btn sm light',week===0?'disabled':'')}${ib('nextWeek','后一周','right',week===0?'disabled':'')}</div></div>
    <section class="panel week-panel"><div class="week-stats">${labels}</div>
      <div class="week-chart">${chart}</div><div class="day-caption">${selectedLine}</div></section>
    <div class="overview"><section class="panel"><div class="panel-head"><div class="panel-label">${ico('grid',19)}<h2>项目进度</h2></div><small>${totals.active} 个活跃项目</small></div>
    <div class="panel-body">${detail||empty('book','这一周没有活动','新建或完成待办、写日志、保存交接稿和提交代码都会计入活动。')}</div></section>
    <div class="column"><section class="panel"><div class="panel-head"><div class="panel-label">${ico('timer',19)}<h2>值得再看看</h2></div></div><div class="panel-body">
    ${week?'<p class="subtle">闲置提醒只按本周的当前进度生成。</p>'+btn('thisWeek','回到本周','arrow','text-link reverse below'):revisit.map(a=>`<button class="revisit-row" data-act="project" data-pid="${a.id}"><span><b>${esc(a.name)}</b><small>${a.idleDays} 天未更新</small></span><p>${esc(a.next||'打开项目查看待办')}</p></button>`).join('')||'<p class="subtle">没有需要提醒的项目。仍有待办且超过 7 天没有活动时，项目会出现在这里。</p>'}
    </div></section>
    <section class="panel"><div class="panel-head"><div class="panel-label">${ico('info',18)}<h2>统计说明</h2></div></div>
    <div class="panel-body week-summary"><p>按本机时间从周一算起，只统计尚未归档的项目。提交和改动来自最近一次扫描，当前未完成数按今天的待办状态计算。</p>
    ${warnings.map(v=>'<div class="warning">'+esc(v)+'</div>').join('')}</div></section></div></div>`
}
