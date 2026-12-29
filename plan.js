((root)=>{
  'use strict';
  const T=root.WeekTime || require('./time.js');
  const minute=60000, week=7*24*60*minute;
  const error=s=>{throw new Error(s);};
  const pad=n=>String(n).padStart(2,'0');
  function clock(input,allowEnd=false) {
    if(allowEnd&&input==='24:00') return 1440;
    if(typeof input!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(input)) error('时刻须为 HH:mm 的 24 小时制。');
    return Number(input.slice(0,2))*60+Number(input.slice(3));
  }
  function offset(minutes){
    return 'UTC'+(minutes<0?'-':'+')+pad(Math.floor(Math.abs(minutes)/60))+':'+pad(Math.abs(minutes)%60);
  }
  function label(s,max=24) {
    if(typeof s!=='string'||!/[^\s\p{Cf}\p{M}]/u.test(s)||s.trim().length>max||/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(s)) error('名称不能为空或含控制字符，最多 '+max+' 个字符。');
    return s.trim();
  }
  function clean(input){
    if(!input||input.version!==1||!Array.isArray(input.team)||!input.team.length||input.team.length>10) error('请提供 1 至 10 个参会地点。');
    const {date,time,duration,weeks,fold}=input;
    if(!Number.isInteger(duration)||duration<1||duration>240)error('会议时长限 1 至 240 分钟。');
    if(!Number.isInteger(weeks)||weeks<1||weeks>26)error('请选择 1 至 26 周。');
    if(!['ask','earlier','later'].includes(fold))error('重复时刻选项无效。');
    clock(time);
    T.addWeeks(date,weeks-1);
    const names=new Set();
    const team=Array.from(input.team,p=>{
      if(!p||typeof p.zone!=='string'||!p.zone.trim()||p.zone.length>80)error('请提供地点的 IANA 时区。');
      const name=label(p.name),zone=p.zone.trim();
      if(names.has(name)) error('“'+name+'”名称重复，请为地点指定不同名称。');
      names.add(name);
      T.local(zone,Date.UTC(2026,0,1));
      if(!Array.isArray(p.days)||!p.days.length||[...p.days].some(n=>!Number.isInteger(n)||n<1||n>7)) error(name+' 至少需要一个有效工作日。');
      if(clock(p.from)===clock(p.to,true))error(name+' 的起止时刻相同。全天可用请填 00:00 至 24:00。');
      return {name,zone,days:[...new Set(p.days)].sort(),from:p.from,to:p.to};
    });
    return {version:1,title:label(input.title,56),date,time,duration,weeks,fold,team};
  }
  function within(wall,person,open,close){
    const t=clock(wall.time);
    if(open<close) return person.days.includes(wall.day)&&open<=t&&t<close;
    return (t>=open&&person.days.includes(wall.day)) ||
      (t<close&&person.days.includes(wall.day===1?7:wall.day-1));
  }
  function fit(person,begin,duration){
    const open=clock(person.from), close=clock(person.to,true);
    const start=T.local(person.zone,begin);
    const end=T.local(person.zone,begin+duration*minute);
    let outside=0;
    // Count elapsed minutes rather than subtracting wall clocks across DST transitions.
    for(let i=0;i<duration;i++){
      const local=i?T.local(person.zone,begin+i*minute):start;
      if(!within(local,person,open,close)) outside++;
    }
    return {start,end,outside};
  }
  function calculate(input){
    const spec=clean(input),{date,time,duration,weeks,fold,team}=spec;
    const host=team[0], cache=new Map();
    const choices=Array.from({length:weeks},(_,index)=>{
      const when=T.addWeeks(date,index);
      const slots=T.resolve(host.zone,when,time);
      let issue='';
      if(!slots.length) issue='该时刻不存在';
      else if(slots.length>1&&fold==='ask')issue='该时刻出现两次，请选择';
      const at=issue?null:slots[fold==='later'?slots.length-1:0];
      return {when,slots,at,issue};
    });
    function build(mode) {
      let conflict=0, outside=0, unresolved=0;
      const impacted=new Set();
      const rows=choices.map(({when,slots,at,issue},i)=>{
        if(mode==='utc'){
          at=choices[0].at===null?null:choices[0].at+week*i;
          issue=at===null?'需先确定首场':'';
          slots=at===null?[]:[at];
        }
        if(at===null){unresolved++;return {index:i,when,at,issue,slots,cells:[]};}
        if(!cache.has(at))cache.set(at,team.map(p=>fit(p,at,duration)));
        const cells=cache.get(at).map(cell=>({...cell}));
        const lost=cells.reduce((n,c,j)=>{if(c.outside)impacted.add(j);return n+c.outside;},0);
        conflict+=Number(!!lost);outside+=lost;
        return {index:i,when,at,slots,issue,cells,lost};
      });
      let previous;
      for(const row of rows) {
        if(row.issue)continue;
        row.cells.forEach((c,i)=>{
          const prev=previous?.cells[i];
          c.changed=!!prev&&['start','end'].some(end=>['time','day','offset'].some(key=>prev[end][key]!==c[end][key]));
        });
        previous=row;
      }
      return {mode,rows,outside,conflict,unresolved,people:impacted.size};
    }
    return {spec,wall:build('wall'),utc:build('utc')};
  }
  function range(cell){
    const {start:a,end:b}=cell;
    const across=a.date!==b.date;
    const change=a.offset!==b.offset;
    return a.date+' '+a.time+(change?' '+offset(a.offset):'')+' – '+(across?b.date+' ':'')+b.time+' '+offset(b.offset);
  }
  function notify(plan,mode){
    const {spec}=plan, branch=plan[mode];
    if(branch.unresolved)error('还有未确定场次，无法生成通知。');
    const lines=[spec.title+' · 每周 '+spec.duration+' 分钟',
      mode==='wall'?'固定 '+spec.team[0].zone+' 当地钟点':'固定 UTC 时刻',
      '时间以各地日期为准，请核对可参加的场次。'];
    for(const r of branch.rows){
      lines.push('', '第 '+(r.index+1)+' 场 · '+new Date(r.at).toISOString().slice(0,16).replace('T',' ')+' UTC');
      const day=n=>'周'+'一二三四五六日'[n-1];
      r.cells.forEach((c,i)=>lines.push(spec.team[i].name+'　'+range(c)+'　'+day(c.start.day)+
        (c.end.date===c.start.date?'':'至'+day(c.end.day))));
    }
    return lines.join('\n');
  }
  function csv(plan,mode){
    const {spec}=plan, branch=plan[mode];
    const rows=[['场次','规则','状态','发起地参考日期','开始UTC','结束UTC','地点','时区','当地开始','开始偏移','当地结束','结束偏移','超界分钟']];
    for(const r of branch.rows) {
      const first=[r.index+1,mode==='wall'?'发起地钟点':'UTC',r.issue||'已排定',r.when];
      if(r.issue){rows.push([...first,...Array(9).fill('')]);continue;}
      const iso=ms=>new Date(ms).toISOString();
      r.cells.forEach(({start:a,end:b,outside},j)=>rows.push([...first,iso(r.at),iso(r.at+spec.duration*minute),
        spec.team[j].name,spec.team[j].zone,a.date+' '+a.time,offset(a.offset),b.date+' '+b.time,offset(b.offset),outside]));
    }
    function quote(value){
      let s=String(value);
      if(/^[\s\p{Cf}]*[=+@'＝＋＠－-]/u.test(s))s="'"+s;
      return '"'+s.replace(/"/g,'""')+'"';
    }
    return '\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n');
  }
  const api={offset,clean,calculate,range,notify,csv};
  root.WeekPlan=api;
  if(typeof module!=='undefined')module.exports=api;
})(globalThis);
