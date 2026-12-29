(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const P=WeekPlan;
  const h=s=>String(s).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[k]);
  const days=['一','二','三','四','五','六','日'];
  const modes={wall:'固定发起地钟点',utc:'固定 UTC 时刻'};
  const opts=['title','date','time','duration','weeks','fold'];
  const site=(name,zone,from='09:00',to='18:00')=>({name,zone,days:[1,2,3,4,5],from,to});
  function example(){
    return {version:1,title:'跨洋产品周会',date:'2026-03-02',time:'09:00',duration:60,weeks:5,fold:'ask',
      team:[site('纽约','America/New_York'),site('伦敦','Europe/London','14:00','15:00'),
            site('班加罗尔','Asia/Kolkata','12:00','21:00')]};
  }
  function empty(){
    const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    const home=zone.includes('/')||zone==='UTC'?zone:'UTC';
    const today=WeekTime.local(home,Date.now()).date;
    return {...example(),title:'新周会',date:today,time:'10:00',duration:30,weeks:8,team:[site('发起地',home)]};
  }
  let draft=example(),mode='wall',plan=null,timer,debounce,onlyConflict=false,isSample=true;
  function notice(msg){
    clearTimeout(timer);$('toast').textContent=msg;$('toast').hidden=false;
    timer=setTimeout(()=>$('toast').hidden=true,3200);
  }
  const zoneNames=['UTC','Asia/Shanghai','Asia/Taipei','Asia/Hong_Kong','Asia/Tokyo','Asia/Singapore','Asia/Seoul',
    'Asia/Kathmandu','Asia/Kolkata','Europe/London','Europe/Paris','Europe/Berlin','America/New_York',
    'America/Chicago','America/Los_Angeles','America/Toronto','Australia/Sydney','Pacific/Auckland'];
  const alias={'北京':'Asia/Shanghai','上海':'Asia/Shanghai','台北':'Asia/Taipei','香港':'Asia/Hong_Kong','伦敦':'Europe/London',
    '首尔':'Asia/Seoul','东京':'Asia/Tokyo','新加坡':'Asia/Singapore','班加罗尔':'Asia/Kolkata','纽约':'America/New_York',
    '洛杉矶':'America/Los_Angeles','旧金山':'America/Los_Angeles','巴黎':'Europe/Paris','柏林':'Europe/Berlin',
    '悉尼':'Australia/Sydney','奥克兰':'Pacific/Auckland','加德满都':'Asia/Kathmandu','多伦多':'America/Toronto'};
  const zones=[...new Set(zoneNames.concat(Intl.supportedValuesOf?.('timeZone')||[]))];
  function dialog(title,body,actions=''){
    $('dialogTitle').textContent=title;
    $('content').innerHTML=body;
    $('foot').innerHTML=actions;
    $('foot').hidden=!actions;
    $('alert').textContent='';
    if(!$('panel').open) $('panel').showModal();
    $('content').scrollTop=0;
  }
  const close=()=>$('panel').close();
  function confirmChange(next,asExample=false){
    const parsed=P.clean(next);
    const savedMode=Object.hasOwn(next,'mode')?next.mode:'wall';
    if(savedMode!=='wall'&&savedMode!=='utc')throw Error('计划文件中的排期规则无效，请检查 mode 字段。');
    dialog('替换当前计划？',`<p>将打开「${h(parsed.title)}」。需要保留当前设置时，请先下载计划文件。</p>`,
      '<button id="cancel">取消</button><button class="solid" id="accept">确认替换</button>');
    $('accept').onclick=()=>{draft=parsed;mode=savedMode;onlyConflict=false;isSample=asExample;close();init();};
    $('cancel').onclick=close;
  }
  const pattern=ds=>ds.join('')==='12345'?'周一至五':ds.length===7?'每天':'周'+ds.map(d=>days[d-1]).join('、');
  function teamCards(){
    $('count').textContent=draft.team.length+' / 10';
    $('add').disabled=draft.team.length>=10;
    $('team').innerHTML=draft.team.map((s,i)=>`<button class="city" data-index="${i}">
      <span class="marker">${i+1}</span>
      <span class="name"><strong>${h(s.name)} ${!i?'<em>发起地</em>':''}</strong>
        <small>${h(s.zone)}</small><small class="avail">${pattern(s.days)} · ${s.from}–${s.to}${s.to<s.from?' 次日':''}</small></span><span class="arrow">›</span>
      </button>`).join('');
  }
  function init(){
    for(const key of opts) $(key).value=draft[key];
    teamCards();compute();
  }
  function editor(i){
    const old=draft.team[i];
    const s=old||site('','');
    let picked=new Set(s.days);
    dialog(old?'编辑地点':'添加地点',`<div class="fields">
      <label class="wide">地点或成员名称<input maxlength="24" id="city" value="${h(s.name)}" placeholder="例如 温哥华设计组"></label>
      <label class="wide">时区<input id="zone" list="zones" autocomplete="off" value="${h(s.zone)}" placeholder="输入 IANA 区域名或常用城市">
      <datalist id="zones">${zones.map(z=>`<option value="${h(z)}"></option>`).join('')}</datalist></label>
      <div class="wide places">${Object.keys(alias).slice(0,12).map(c=>`<button data-zone="${c}">${c}</button>`).join('')}</div>
      <div class="wide">工作日<div class="days">${days.map((d,j)=>`<button aria-label="星期${d}" data-day="${j+1}" aria-pressed="${picked.has(j+1)}">${d}</button>`).join('')}</div></div>
      <label>开始 HH:mm<input id="from" maxlength="5" value="${s.from}"></label>
      <label>结束 HH:mm<input id="to" maxlength="5" value="${s.to}"></label>
      <p class="wide help">全天可填 00:00 至 24:00。若结束早于开始，按前一日历日的工作日设置延伸至次日。</p>
      ${i?'<label class="wide inline"><input type="checkbox" id="host">设为发起地，保留输入的首场日期和钟点</label>':''}
      </div>`,
      (old&&draft.team.length>1?'<button class="danger" id="remove">移除</button>':'')+
      '<button id="cancel">取消</button><button id="accept" class="solid">保存地点</button>');
    $('cancel').onclick=close;
    for(const b of document.querySelectorAll('[data-zone]')) b.onclick=()=>{
      $('zone').value=alias[b.dataset.zone];
      if(!$('city').value||Object.hasOwn(alias,$('city').value))$('city').value=b.dataset.zone;
    };
    for(const b of document.querySelectorAll('[data-day]')) b.onclick=()=>{
      const k=+b.dataset.day;
      if(picked.has(k))picked.delete(k);else picked.add(k);
      b.setAttribute('aria-pressed',String(picked.has(k)));
    };
    const replace=team=>{draft.team=team;isSample=false;onlyConflict=false;close();teamCards();compute();};
    if($('remove')) $('remove').onclick=()=>{
      if(i===0&&$('remove').textContent==='移除'){
        $('alert').textContent='移除后，第二个地点将成为发起地，首场日期和钟点不变。';
        $('remove').textContent='确认移除';return;
      }
      replace(draft.team.filter((_,n)=>n!==i));
    };
    $('accept').onclick=()=>{
      const z=$('zone').value.trim();
      const zone=Object.hasOwn(alias,z)?alias[z]:z;
      const item={name:$('city').value.trim(),zone,days:[...picked].sort(),from:$('from').value.trim(),to:$('to').value.trim()};
      const team=draft.team.slice(); team[i]=item;
      if($('host')?.checked)team.unshift(...team.splice(i,1));
      try {replace(P.clean({...example(),team}).team);}
      catch(e){$('alert').textContent=e.message;}
    };
  }

  // An elapsed week can move the host's local start to a neighbouring day.
  const hostDate=r=>r.issue?r.when+'（参考）':r.cells[0].start.date;
  function branch(key){
    const b=plan[key], first=plan.spec.team[0];
    const sub=key==='wall'?first.name+' '+plan.spec.time:
      (b.rows[0].issue?'等待确定首场':WeekTime.local('UTC',b.rows[0].at).time+' UTC');
    const blocks=b.rows.map(r=>{
      const label=`第 ${r.index+1} 周 · 发起地 ${hostDate(r)}　${r.issue?'待定 · '+r.issue:(r.lost?'超界 '+r.lost+' 人分钟':'全程可用')}`;
      return `<i class="${r.issue?'uncertain':r.lost?'outside':'inside'}" title="${h(label)}"></i>`;
    }).join('');
    return `<button class="method" data-mode="${key}" aria-pressed="${mode===key}">
      <span class="cap"><strong>${modes[key]}</strong><span class="radio"></span></span>
      <span class="rule">${h(sub)} · 每周</span>
      <span class="big">${b.unresolved?`<b>${b.unresolved}</b> 周待定`:`<b>${b.conflict}</b> / ${b.rows.length} 周超界`}</span>
      <span class="strip" aria-hidden="true">${blocks}</span>
      <span class="totals">${b.unresolved===b.rows.length?'暂无可核对的场次':(b.unresolved?'已确定部分 · ':'')+b.people+' 个地点超界　'+b.outside+' 人分钟'}</span>
    </button>`;
  }
  function draw(){
    const {spec,wall,utc}=plan, b=plan[mode];
    const dates=spec.weeks===1?hostDate(b.rows[0]):hostDate(b.rows[0])+' — '+hostDate(b.rows.at(-1));
    $('range').textContent=(isSample?'示例计划　·　':'')+'发起地日期 '+dates+'　/　'+spec.weeks+' 周';
    $('heading').textContent=spec.title;
    let summary='';
    if(utc.unresolved){
      summary=wall.rows[0].slots.length?'首场时刻出现两次，两种规则均待定。请选择第一次或第二次。':
        '首场时刻不存在，两种规则均待定。请调整首场日期或时间。';
    }else if(wall.unresolved){
      const action=wall.rows.some(r=>r.issue&&!r.slots.length)?'调整首场日期或时间':'选择重复时刻的处理方式';
      summary=`${modes.wall}有 ${wall.unresolved} 周待定，可${action}。${modes.utc}的 ${spec.weeks} 周均已排定。`;
    }else if(wall.conflict!==utc.conflict){
      const winner=wall.conflict<utc.conflict?'wall':'utc';
      const extra=winner==='wall'?wall.outside-utc.outside:utc.outside-wall.outside;
      summary=modes[winner]+' 可少 '+Math.abs(wall.conflict-utc.conflict)+' 个超界周'+
        (extra>0?'，但多 '+extra+' 人分钟。':'。');
    }else if(wall.outside!==utc.outside){
      const win=wall.outside<utc.outside?'wall':'utc';
      summary='两种规则超界周数相同。'+modes[win]+' 少 '+Math.abs(wall.outside-utc.outside)+' 人分钟。';
    }else{
      summary=wall.rows.every((r,i)=>r.at===utc.rows[i].at)?'在所选日期内，两种规则的实际开会时间相同。':'两种规则的超界周数和人分钟相同，请核对具体日期。';
    }
    $('solution').innerHTML=`<div class="compare">${branch('wall')}${branch('utc')}</div><p class="summary">${h(summary)}<span>点选两种规则，查看下方明细。</span></p>`;
    const show=b.rows.filter(r=>!onlyConflict||r.issue||r.lost);
    const cells=r=>{
      if(r.issue) return `<td class="gap" colspan="${spec.team.length}">${r.issue}</td>`;
      return r.cells.map(c=>{
        const a=c.start,z=c.end;
        const change=a.offset!==z.offset;
        return `<td class="${c.outside?'warn':''}">
          <div class="times">${a.time} – ${z.time}${a.date!==z.date?' <sup>至 '+z.date.slice(5)+'</sup>':''}</div>
          <div class="offset">${a.date.slice(5)} 周${days[a.day-1]}　${P.offset(a.offset)}${change?' → '+P.offset(z.offset):''}</div>
          <div class="flags">${c.outside?`<span>超界 ${c.outside} 分</span>`:''}${c.changed?'<em>较上次变化</em>':''}</div>
        </td>`;
      }).join('');
    };
    $('matrix').innerHTML=`<div class="matrixHead"><h3>逐周核对</h3>
      <label class="inline"><input id="conflicts" type="checkbox" ${onlyConflict?'checked':''}>只看超界或待定</label>
      <button id="csv">导出 CSV</button><button class="solid" id="text" ${b.unresolved?'disabled':''}>生成通知</button></div>
      <div class="scroll"><table>
      <thead><tr><th>周次 <small>首场起算</small></th>${spec.team.map((p,i)=>`<th>${h(p.name)}${!i?'<em>发起地</em>':''}<small>${h(p.zone)}</small></th>`).join('')}</tr></thead>
      <tbody>${show.map(r=>`<tr><th>第 ${r.index+1} 周
        <small>${r.at===null?hostDate(r):WeekTime.local('UTC',r.at).time+' UTC'}</small></th>${cells(r)}</tr>`).join('')}</tbody>
      </table></div>${!show.length?`<div class="empty">按${modes[mode]}，每周均在所有地点的可用时段内。</div>`:''}`;
    $('note').textContent='绿色表示全程可用，橙色表示有超界，斜纹表示待定。每个地点按 1 人计。当地日期可能不同，跨日请核对通知中的完整日期。时区规则来自当前设备，不含公休日或个人日历。';
    $('conflicts').onchange=e=>{onlyConflict=e.target.checked;draw();};
    $('text').onclick=notification;
    $('csv').onclick=()=>download(P.csv(plan,mode),'csv','text/csv');
    for(const btn of document.querySelectorAll('[data-mode]'))btn.onclick=()=>{mode=btn.dataset.mode;draw();};
  }
  function compute(){
    clearTimeout(debounce);
    try {
      plan=P.calculate(draft);
      $('save').disabled=false;
      draw();
    }catch(e){
      plan=null;$('save').disabled=true;
      $('range').textContent='检查输入';$('heading').textContent='暂时无法预演';
      $('solution').textContent=e.message;
      $('matrix').innerHTML='';$('note').textContent='';
    }
  }
  function download(text,ext,mime){
    const a=document.createElement('a');
    const url=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}));
    a.href=url;a.download='同刻-'+draft.title.replace(/[\\/:*?"<>|]/g,'-')+'-'+mode+'.'+ext;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function notification(){
    dialog('会议通知草稿','<p>请先核对下列内容，复制后自行发送。未连接日历或通信账号。</p><textarea readonly aria-label="通知" id="draft"></textarea>',
      '<button id="txt">下载文本</button><button id="copy" class="solid">复制通知</button>');
    $('draft').value=P.notify(plan,mode);
    $('txt').onclick=()=>download($('draft').value,'txt','text/plain');
    $('copy').onclick=async()=>{
      const area=$('draft');
      try {await navigator.clipboard.writeText(area.value);$('copy').textContent='已复制';}
      catch {area.select();$('alert').textContent='已选中文字，请用 Ctrl+C 复制。';}
    };
  }
  $('how').onclick=()=>dialog('如何核对一系列周会',`<p>两种规则从同一场开始。固定发起地钟点时，每七个当地日历日再安排同一时刻。固定 UTC 时，每过 168 小时安排一次，不随当地换季改钟。</p>
    <h3>为什么会显示待定</h3><p>春季调整时钟可能跳过首选时间。秋季同一个时刻可能出现两次。若有重复时刻，请选择第一次或第二次，该规则会用于所有重叠周。跳过的时刻不会自动顺延。</p>
    <h3>超界如何计算</h3><p>逐分钟查看每个地点的可用时段。至少一个地点有一分钟超出即计一个超界周。时长为实际经过的分钟，结束时刻不占下一分钟。同一个地点按一人计算。每处可设一个时段，夜间时段按起始工作日计算。</p>
    <p>支持 2000 至 2050 年，1 至 26 周、每次 1 至 240 分钟、1 至 10 个地点。设备时区库更新可能影响预演，发邀请前请再核对。</p>`);
  $('team').onclick=e=>{const b=e.target.closest('[data-index]');if(b)editor(+b.dataset.index);};
  $('add').onclick=()=>editor(draft.team.length);
  $('close').onclick=close;
  $('save').onclick=()=>{if(plan)download(JSON.stringify({...plan.spec,mode},null,2),'json','application/json');};
  $('sample').onclick=()=>confirmChange(example(),true);
  $('reset').onclick=()=>confirmChange(empty());
  $('load').onclick=()=>$('file').click();
  $('file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try{
      if(file.size>256000) throw Error('计划文件过大。');
      confirmChange(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())));
    }catch(err){notice(err instanceof SyntaxError?'无法识别计划文件。':err.message);}
  };
  for (const key of opts)$(key).addEventListener('input',e=>{
    draft[key]=['duration','weeks'].includes(key)?e.target.valueAsNumber:e.target.value;
    isSample=false;onlyConflict=false;plan=null;$('save').disabled=true;
    $('matrix').replaceChildren();$('solution').textContent='正在重新核对…';
    clearTimeout(debounce);debounce=setTimeout(compute,140);
  });
  init();
})();
