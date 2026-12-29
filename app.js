"use strict";
// 강의 제목과 실제 시간(초). EBSi 강의 목록 기준
const L=[["선분의 내분점",1112],["두 직선의 평행조건",1068],["점과 직선 사이의 거리(1)",955],["점과 직선 사이의 거리(2)",1055],["원의 방정식",1090],["원과 직선의 위치 관계(1)",1040],["원과 직선의 위치 관계(2)",1140],["좌표평면에서의 평행이동",1118],["좌표평면에서의 대칭이동",1160],["집합의 뜻과 표현(1)",1045],["집합의 뜻과 표현(2)",1167],["두 집합 사이의 포함관계",1088],["집합의 연산",1129],["명제의 참, 거짓",1106],["명제의 역",1110],["함수의 뜻",954],["함수의 합성",1035],["역함수",1078],["유리함수의 그래프",1130],["무리함수의 그래프",1169]];
const C=window.CONFIG,$=i=>document.getElementById(i),app=$("app");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const kday=(d=new Date())=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(d);
const ktime=d=>d?new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul",dateStyle:"short",timeStyle:"short"}).format(new Date(d)):"";
const D=[];for(let t=Date.parse(C.firstDay+"T00:00Z");t<=Date.parse(C.lastDay+"T00:00Z");t+=864e5)D.push(new Date(t).toISOString().slice(0,10));
const md=d=>+d.slice(5,7)+"/"+ +d.slice(8),wd=d=>"일월화수목금토"[new Date(d+"T00:00Z").getUTCDay()];
const secs=a=>[...a].reduce((t,n)=>t+L[n-1][1],0);
const hm=s=>{const m=Math.ceil(s/60-1e-9),h=Math.floor(m/60);return (h?h+"시간 ":"")+(m%60||!h?m%60+"분":"")};
const mmss=s=>Math.floor(s/60)+"분 "+String(s%60).padStart(2,"0")+"초";
const names=a=>{const o=[];for(const n of [...a].sort((x,y)=>x-y)){const l=o[o.length-1];l&&l[1]===n-1?l[1]=n:o.push([n,n])}return o.map(([x,y])=>x===y?x+"강":x+"~"+y+"강").join(", ")};
const T={A:["ok","승인"],P:["wait","확인 중"],R:["bad","반려"]},tag=s=>`<span class="tag ${T[s][0]}">${T[s][1]}</span>`;

const ready=/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(C.url)&&!/여기에/.test(C.key);
// 공용 컴퓨터를 생각해, 창을 닫으면 로그인이 풀리도록 sessionStorage 를 씀
const db=ready?supabase.createClient(C.url,C.key,{auth:{storage:sessionStorage,detectSessionInUrl:false,flowType:"pkce"}}):null;

let me=null,subs=[],stu=[],urls={},busy=false,note="",err="";
// 카카오톡 같은 앱 속 브라우저에서는 구글이 로그인을 막음
// 선생님 아이디 math1 -> Supabase에는 math1@teacher.invalid 로 등록. 이메일로 만든 계정은 이메일 그대로 입력
const staffMail=v=>v.includes("@")?v:v.toLowerCase()+"@teacher.invalid";
const inApp=/KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(navigator.userAgent),kakao=/KAKAOTALK/i.test(navigator.userAgent);
const here=location.origin+location.pathname;
const NOACC="등록되지 않은 계정입니다. 학교에서 받은 구글 계정을 골랐는지 확인하고, 그래도 안 되면 수학 선생님께 말씀해 주세요.";
let pick=[],files=[],tab="q",rej=0,del="",issued=null,changing=false,staffOpen=false;

async function run(q){const r=await q;if(r.error)throw r.error;return r.data}
async function manage(body){let r;try{r=await db.functions.invoke("manage",{body})}catch{r={error:1}}
  if(r.error)throw Error("계정 관리 기능에 연결하지 못했습니다. 인터넷 연결이나 Edge Function 설치를 확인해 주세요.");
  if(r.data.error)throw Error(r.data.error);return r.data}
const korean=e=>{const m=e?.message||"";return /[가-힣]/.test(m)?m:/invalid login/i.test(m)?"아이디 또는 비밀번호가 맞지 않습니다.":/rate|too many/i.test(m)?"시도가 너무 많습니다. 잠시 뒤 다시 해 주세요.":"처리하지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요."};

async function who(){
  const {data}=await db.auth.getSession();if(!data.session)return me=null;
  const u=data.session.user;
  const s=await run(db.from("staff").select("*").eq("id",u.id).maybeSingle());
  if(s)return me={role:"staff",email:u.email,...s};
  const x=await run(db.from("students").select("*").eq("id",u.id).maybeSingle());
  if(x&&x.active)return me={role:"student",email:u.email,...x};
  await db.auth.signOut({scope:"local"});me=null;
  throw Error(x?"사용이 멈춘 학번입니다. 수학 선생님께 말씀해 주세요.":NOACC);
}
async function load(){
  if(!me||me.must_change)return;
  if(me.role==="student"){subs=await run(db.from("submissions").select("*").eq("student_id",me.id).order("id"));return}
  const [a,b,c]=await Promise.all([run(db.from("students").select("*").order("sid")),run(db.from("student_admin").select("*")),run(db.from("submissions").select("*").order("id"))]);
  const m=new Map(b.map(x=>[x.student_id,x]));
  stu=a.map(x=>({...x,p:+(m.get(x.id)?.prev_hours||0),f:!!m.get(x.id)?.face}));subs=c;
  await sign(subs.filter(s=>s.status==="P").flatMap(s=>s.paths));
}
async function sign(paths){const need=paths.filter(p=>!urls[p]||urls[p].t<Date.now());if(!need.length)return;
  for(const r of await run(db.storage.from("captures").createSignedUrls(need,3600)))if(r.signedUrl)urls[r.path]={u:r.signedUrl,t:Date.now()+3e6}}

const of=id=>subs.filter(s=>s.student_id===id),got=(id,s)=>new Set(of(id).filter(x=>x.status===s).flatMap(x=>x.lecs));
const st=id=>stu.find(x=>x.id===id);
const left=x=>Math.max(0,(C.goalHours-x.p)*3600-secs(got(x.id,"A")));
const done=x=>!left(x)&&x.f;
const state=x=>!x.active?["","사용 멈춤"]:done(x)?["ok","이수 가능"]:!left(x)?["wait","대면만 남음"]:["","진행 중"];
const sent=(id,d)=>of(id).some(s=>s.day===d&&s.status!=="R");
const msgs=()=>(err?`<p class="err" role="alert">${esc(err)}</p>`:"")+(note?`<p class="msg" role="status">${esc(note)}</p>`:"");

const home=()=>`<section class="band top"><div class="hero"><div class="gap"><h1>공통수학2 최소성취수준 보장지도 학습실</h1><p style="font-size:18px">EBSi 강의 20강을 듣고, 매일 진도율 화면을 캡처해서 올려 주세요. 집에서 휴대폰으로 해도 됩니다.</p><p><span class="tag wait" style="font-size:18px;white-space:normal">${esc(C.notice)}</span></p></div>
<div class="login gap"><h2>로그인</h2>${msgs()}${ready?"":'<p class="err">아직 설치 중입니다. config.js 파일에 Supabase 키를 넣어 주세요.</p>'}${inApp?`<p class="err">이 앱 안에서는 구글 로그인이 되지 않습니다. 크롬이나 사파리에서 열어 주세요.</p>${kakao?`<a class="btn go" style="text-align:center;text-decoration:none" href="kakaotalk://web/openExternal?url=${encodeURIComponent(here)}">다른 브라우저로 열기</a>`:""}<small>주소: ${esc(here)}</small>`:`<button class="go" id="goo" data-a="google" ${ready&&!busy?"":"disabled"}>${busy?"처리하는 중":"학교 구글 계정으로 로그인"}</button><small>구글 비밀번호는 구글 화면에서만 입력합니다. 이 사이트에는 전달되지 않습니다.</small>`}
<details ${staffOpen?"open":""}><summary>선생님 로그인</summary><form id="login" class="gap" style="margin-top:12px"><label>아이디<input id="uid" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label><label>비밀번호<input id="pw" name="password" type="password" autocomplete="current-password" required></label><button ${ready&&!busy?"":"disabled"}>로그인</button></form></details></div></div></section>
<section class="band gap"><h2>이렇게 하면 됩니다</h2><ol class="steps"><li><b>EBSi 로그인</b><a href="${esc(C.course)}" target="_blank" rel="noopener">공통수학2 강좌</a>로 들어가 수강신청을 합니다.</li><li><b>강의 듣기</b>1강부터 차례로 듣습니다. 한 강은 16~20분입니다.</li><li><b>진도율 캡처</b>전체 진도율(%)이 보이게 화면을 캡처합니다.</li><li><b>여기에 올리기</b>로그인해서 들은 강의를 체크하고 캡처를 올리면 끝입니다.</li></ol></section>
<section class="band zone"><div class="two"><div class="gap"><h2>왜 해야 하나요?</h2><p>공통수학2 학점을 받는 데 필요한 보충 학습입니다. 기한 안에 마치지 않으면 학점을 받지 못할 수 있습니다. 어려운 점이 있으면 미루지 말고 선생님께 바로 말해 주세요.</p></div><div class="gap"><h2>이용 방법</h2><ul class="t"><li>학교에서 받은 구글 계정으로 로그인합니다. 이 사이트에 따로 가입하거나 비밀번호를 만들 필요가 없습니다.</li><li>캡처에는 강좌 이름과 진도율 숫자가 함께 보여야 합니다.</li><li>반려되면 이유를 읽고 다시 올리면 됩니다.</li><li>카카오톡에서 연 화면에서는 구글 로그인이 막힙니다. 크롬이나 사파리로 여세요.</li><li>학교 컴퓨터에서는 다 쓴 뒤 이 사이트와 구글 계정을 모두 로그아웃하세요.</li></ul></div></div></section>`;

const password=()=>`<section class="band"><div class="gap" style="max-width:520px"><h2>새 비밀번호를 정해 주세요</h2><p>${me.must_change?"처음 로그인했거나 비밀번호가 초기화되어, 새 비밀번호로 바꿔야 합니다.":"지금 비밀번호를 확인한 뒤 바꿉니다."} 영문과 숫자를 섞어 8자 이상으로 정하세요. 다른 사이트에서 쓰는 비밀번호는 피하세요.</p>${msgs()}<form id="newpw" class="gap"><input type="text" name="username" autocomplete="username" value="${esc(me.email.replace(/@teacher\.invalid$/,""))}" hidden>${me.must_change?"":'<label class="f">지금 비밀번호<input id="p0" type="password" autocomplete="current-password" required></label>'}<label class="f">새 비밀번호<input id="p1" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><label class="f">한 번 더<input id="p2" type="password" autocomplete="new-password" required></label><div class="row"><button class="go" ${busy?"disabled":""}>비밀번호 바꾸기</button>${me.must_change?"":'<button type="button" data-a="pwno">취소</button>'}</div></form></div></section>`;

const student=()=>{const A=got(me.id,"A"),P=got(me.id,"P"),n=A.size,t=kday();
return `<section class="band top"><div class="hero"><div class="gap"><p>학번 ${esc(me.sid)}</p><p><span class="big">${n}</span> <span style="font-size:22px">/ 20강 승인</span></p><div class="meter"><i style="width:${n*5}%"></i></div><p class="s">${n===20?"20강을 모두 마쳤습니다. 수고했어요.":P.size?`선생님이 확인 중인 강의가 ${P.size}강 있습니다.`:"오늘 들은 강의를 아래에서 제출하세요."}</p></div><div class="gap"><p>날짜별 제출</p><div class="days">${D.map(d=>{const y=sent(me.id,d);return `<div class="${y?"on":""} ${d===t?"now":""}">${md(d)}<br>${wd(d)}<br><b>${y?"제출":d<t?"없음":d===t?"오늘":"–"}</b></div>`}).join("")}</div></div></div></section>
<section class="band gap">${msgs()}<div class="row" style="justify-content:space-between"><h2>어디까지 들었나요?</h2><div class="row"><a class="btn" href="${esc(C.course)}" target="_blank" rel="noopener">EBSi 강좌 열기</a><button id="next3" data-a="next3">다음 3강 한 번에 체크</button></div></div>
<div class="lecs">${L.map(([n,s],i)=>{const k=i+1,a=A.has(k),p=P.has(k),c=pick.includes(k);return `<button class="lec ${a?"A":p?"P":""}" id="l${k}" data-a="pick" data-k="${k}" aria-pressed="${c}" ${a||p||busy?"disabled":""}><i>${a||c?"✓":p?"…":""}</i><span>${k}강 ${n}<em>${a?"승인됨":p?"확인 중":mmss(s)}</em></span></button>`}).join("")}</div></section>
<section class="band zone gap"><h2>진도율 캡처 올리기</h2><div class="drop gap"><div class="row"><label class="btn" for="file">캡처 고르기</label><input id="file" type="file" accept="image/*" multiple style="position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0" ${busy?"disabled":""}><small>강좌 이름과 진도율이 보이는 화면, 최대 5장</small></div><div class="shots">${files.map((f,i)=>`<div class="thumb"><img src="${f.u}" alt="고른 캡처 ${i+1}"><button data-a="drop" data-k="${i}" aria-label="캡처 ${i+1} 빼기" ${busy?"disabled":""}>빼기</button></div>`).join("")}</div></div>
<div class="row"><button class="go" id="send" data-a="send" ${pick.length&&files.length&&!busy?"":"disabled"}>${busy?"올리는 중입니다":pick.length?names(pick)+" 제출":"제출"}</button><small>강의 체크와 캡처가 모두 있어야 제출됩니다.</small></div></section>
<section class="band gap"><h2>내 제출 기록</h2><div class="hist">${[...subs].reverse().map(s=>`<div><b>${md(s.day)}</b><p>${names(s.lecs)}${s.status==="R"?`<br><span style="color:var(--hot)">${esc(s.reason)}</span>`:""}</p><div class="row">${tag(s.status)}</div></div>`).join("")||"<p>아직 제출한 기록이 없습니다.</p>"}</div></section>`};

const admin=()=>{const on=stu.filter(x=>x.active),q=subs.filter(s=>s.status==="P"),t=kday();
const b=(k,n)=>`<button id="t-${k}" data-a="tab" data-k="${k}" class="${tab===k?"go":""}" aria-pressed="${tab===k}">${n}</button>`;
return `<section class="band top gap"><h2>선생님 화면</h2><div class="nums"><div><b>${q.length}</b>확인할 제출</div><div><b>${on.filter(x=>sent(x.id,t)).length}/${on.length}</b>오늘 제출한 학생</div><div><b>${on.filter(x=>!x.f).length}</b>대면 지도 남음</div><div><b>${on.filter(done).length}</b>이수 가능</div></div></section>
<section class="band gap"><div class="row">${b("q","제출 확인")}${b("s","학생 현황")}${b("m","학생 관리")}${b("x","기록 내려받기")}</div>${msgs()}${issued?slip():""}${({q:queue,s:status,m:people,x:records})[tab](q)}</section>`};
const slip=()=>`<div class="issued gap"><h3>연결된 구글 계정</h3><p>학생은 아래 계정으로만 들어올 수 있습니다. 실제 계정과 같은지 확인해 주세요.</p><table><thead><tr><th>학번<th>구글 계정</tr></thead><tbody>${issued.map(r=>`<tr><td>${esc(r.sid)}<td>${r.email?`<b>${esc(r.email)}</b>`:`<span style="color:var(--hot)">${esc(r.error)}</span>`}</tr>`).join("")}</tbody></table><div class="row"><button class="go" data-a="copy">복사</button><button data-a="slipno">닫기</button></div></div>`;
const queue=q=>q.length?`<div>${q.map(s=>{const x=st(s.student_id);if(!x)return "";const g=new Set([...got(x.id,"A"),...s.lecs]),af=Math.max(0,(C.goalHours-x.p)*3600-secs(g));
return `<div class="q"><div>${s.paths.map(p=>urls[p]?`<button class="shot" data-a="big" data-p="${esc(p)}" aria-label="크게 보기"><img src="${esc(urls[p].u)}" alt="${esc(x.sid)} 학생의 캡처"></button>`:"<p>캡처를 불러오지 못했습니다.</p>").join("")}</div><div class="gap"><div class="row"><h3>${esc(x.sid)}</h3><small>${ktime(s.created_at)} 제출</small></div><p><b>${names(s.lecs)}</b>, 강의 시간 ${hm(secs(s.lecs))}</p><p>승인하면 승인 강의가 모두 ${g.size}강(진도율 약 ${g.size*5}%)이 되고, 남은 시수가 <b>${hm(left(x))}</b>에서 <b>${hm(af)}</b>으로 줄어듭니다.</p>
${rej===s.id?`<label class="f">반려 이유 (학생에게 보입니다)<input id="why" maxlength="300" value="진도율 숫자가 보이지 않아요. 다시 캡처해 주세요."></label><div class="row"><button class="no" data-a="rejok" data-k="${s.id}">반려하기</button><button data-a="rejno">취소</button></div>`:`<div class="row"><button class="go" data-a="ok" data-k="${s.id}" ${busy?"disabled":""}>승인</button><button class="no" data-a="rej" data-k="${s.id}">반려</button></div>`}</div></div>`}).join("")}</div>`:"<p>확인할 제출이 없습니다.</p>";
const status=()=>{const t=kday();return stu.length?`<p class="s">남은 시수 = ${C.goalHours}시간 − 예방지도 − 승인된 강의의 실제 시간. 이 표는 선생님에게만 보입니다.</p><table class="stack"><thead><tr><th>학번<th>예방지도(시간)<th>승인 강의<th>남은 시수<th>대면<th>날짜별 제출<th>상태</tr></thead><tbody>${stu.map(x=>{const A=got(x.id,"A"),l=left(x),z=state(x);return `<tr class="${x.active?"":"off"}"><td data-l="학번"><b>${esc(x.sid)}</b></td><td data-l="예방지도"><input id="p${x.id}" type="number" min="0" max="9" step="0.5" value="${x.p}" data-p="${x.id}" aria-label="${esc(x.sid)} 예방지도 시간"></td><td data-l="승인 강의">${A.size}강, ${hm(secs(A))}</td><td data-l="남은 시수"><b>${l?hm(l):"없음"}</b></td><td data-l="대면"><input id="f${x.id}" type="checkbox" ${x.f?"checked":""} data-f="${x.id}" aria-label="${esc(x.sid)} 대면 지도 완료"></td><td data-l="날짜별"><span class="dots">${D.map(d=>`<i class="${sent(x.id,d)?"y":d<t?"x":""}" title="${md(d)} ${sent(x.id,d)?"제출":d<t?"미제출":"아직"}"></i>`).join("")}</span></td><td data-l="상태"><span><span class="tag ${z[0]}">${z[1]}</span></span></td></tr>`}).join("")}</tbody></table><p class="s">날짜 칸은 ${md(D[0])}부터 ${md(D[D.length-1])}까지입니다. 청록은 제출, 빨강은 지난 날짜에 제출 없음.</p>`:"<p>등록된 학생이 없습니다. ‘학생 관리’에서 학번을 추가해 주세요.</p>"};
const people=()=>`<form id="add" class="gap"><label class="f">추가할 학번 5자리 (여러 명은 줄을 바꾸거나 쉼표로 구분). 학교 구글 계정은 학번에 맞춰 자동으로 연결됩니다.<textarea id="sids" rows="4" inputmode="numeric" required></textarea></label><div><button class="go" ${busy?"disabled":""}>${busy?"처리하는 중":"학생 추가"}</button></div></form><table class="stack"><thead><tr><th>학번<th>로그인<th>관리</tr></thead><tbody>${stu.map(x=>`<tr class="${x.active?"":"off"}"><td data-l="학번"><b>${esc(x.sid)}</b></td><td data-l="로그인">${x.active?"가능":"멈춤"}</td><td data-l="관리"><div class="row mng">${del===x.id?`<span>캡처와 기록까지 모두 지웁니다. 되돌릴 수 없습니다.</span><button class="no" data-a="delok" data-k="${x.id}" ${busy?"disabled":""}>완전 삭제</button><button data-a="delno">취소</button>`:`<button data-a="tog" data-k="${x.id}" ${busy?"disabled":""}>${x.active?"사용 멈춤":"다시 사용"}</button>${x.active?"":`<button class="no" data-a="del" data-k="${x.id}">삭제</button>`}`}</div></td></tr>`).join("")}</tbody></table>`;
const records=()=>`<div class="row"><button class="go" data-a="xls" ${busy?"disabled":""}>엑셀 내려받기</button><button data-a="zip" ${busy?"disabled":""}>${busy?"처리하는 중":"캡처 전체 내려받기 (압축 파일)"}</button></div><p class="s">내려받은 파일에는 학번과 이수 정보가 들어 있으니 업무용 컴퓨터에만 보관하세요.</p><div class="scroll"><table style="min-width:760px"><thead><tr><th>학번<th>제출일<th>강의<th>강의 시간<th>결과<th>확인한 선생님<th></tr></thead><tbody>${[...subs].reverse().map(s=>`<tr><td>${esc(st(s.student_id)?.sid)}<td>${md(s.day)}<td>${names(s.lecs)}<td>${mmss(secs(s.lecs))}<td>${tag(s.status)}<td>${esc(s.reviewer||"–")}<td class="mng"><button data-a="show" data-k="${s.id}">캡처</button> ${s.status==="A"?`<button data-a="undo" data-k="${s.id}" ${busy?"disabled":""}>승인 취소</button>`:""}</tr>`).join("")}</tbody></table></div>`;

function draw(top){
  const f=document.activeElement?.id;
  $("bar").hidden=!me;
  if(me)$("bar").innerHTML=`<b>${esc(me.role==="staff"?me.name+" 선생님":"학번 "+me.sid)}</b><div class="row">${me.must_change?"":'<button data-a="reload">새로고침</button>'+(me.role==="staff"?'<button data-a="pwgo">비밀번호 변경</button>':"")}<button data-a="logout">로그아웃</button></div>`;
  app.innerHTML=!me?home():me.must_change||changing?password():me.role==="staff"?admin():student();
  if(top)scrollTo(0,0);else if(f)$(f)?.focus({preventScroll:true});
}
// 처리하는 동안 버튼을 잠그고, 끝나면 최신 자료를 다시 불러옴
async function work(fn,top){if(busy)return;busy=true;err=note="";draw();
  try{note=(await fn())||""}catch(e){console.error(e);err=korean(e)}
  try{await load()}catch(e){console.error(e);err=err||korean(e)}
  busy=false;draw(top||!!err)}
function clear(){files.forEach(f=>URL.revokeObjectURL(f.u));me=null;subs=[];stu=[];urls={};pick=[];files=[];tab="q";rej=0;del="";issued=null;changing=false}

// 캡처를 JPG로 줄임. 사진 속 위치 정보 등도 함께 사라짐
async function shrink(file){
  const u=URL.createObjectURL(file),im=new Image();
  try{im.src=u;await im.decode()}catch{throw Error(`${file.name}: 열 수 없는 그림입니다. 화면 캡처(PNG, JPG)를 골라 주세요.`)}finally{URL.revokeObjectURL(u)}
  const k=Math.min(1,2000/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));
  const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);
  const b=await new Promise(r=>c.toBlob(r,"image/jpeg",.85));if(!b)throw Error("그림을 처리하지 못했습니다. 다시 골라 주세요.");
  return {b,u:URL.createObjectURL(b)};
}
const lib=src=>new Promise((ok,no)=>{if(document.querySelector(`script[src="${src}"]`))return ok();const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(Error("내려받기 기능을 불러오지 못했습니다."))};document.body.append(s)});
function save(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
const review=(id,action,reason="")=>run(db.rpc("review_submission",{p_id:+id,p_action:action,p_reason:reason}));

const act={
  async reload(){rej=0;await work(who)},
  pwgo(){changing=true;note=err="";draw(1)},pwno(){changing=false;note=err="";draw(1)},
  async logout(){await db.auth.signOut({scope:"local"});clear();note=err="";draw(1)},
  pick(e){const k=+e.k;pick=pick.includes(k)?pick.filter(n=>n!==k):[...pick,k];note=err="";draw()},
  next3(){const u=new Set([...got(me.id,"A"),...got(me.id,"P"),...pick]);pick.push(...L.map((_,i)=>i+1).filter(k=>!u.has(k)).slice(0,3));note=err="";draw()},
  drop(e){URL.revokeObjectURL(files[+e.k].u);files.splice(+e.k,1);draw()},
  send(){work(async()=>{
    for(const f of files)if(!f.path){const p=`${me.id}/${crypto.randomUUID()}.jpg`;await run(db.storage.from("captures").upload(p,f.b,{contentType:"image/jpeg"}));f.path=p}
    await run(db.rpc("submit_lectures",{p_lecs:pick,p_paths:files.map(f=>f.path)}));
    files.forEach(f=>URL.revokeObjectURL(f.u));files=[];pick=[];return "제출했습니다. 선생님이 확인하면 ‘승인’으로 바뀝니다."},1)},
  tab(e){tab=e.k;note=err="";rej=0;del="";draw()},
  ok(e){work(async()=>{const s=subs.find(x=>x.id==e.k);await review(e.k,"approve");return `${st(s.student_id).sid} 학생의 ${names(s.lecs)}을 승인했습니다.`})},
  rej(e){rej=+e.k;note=err="";draw();$("why").focus()},rejno(){rej=0;draw()},
  rejok(e){const r=$("why").value;work(async()=>{await review(e.k,"reject",r);rej=0;return "반려했습니다. 학생 화면에 이유가 보입니다."})},
  undo(e){work(async()=>{await review(e.k,"undo");return "승인을 취소했습니다. ‘제출 확인’에서 다시 처리할 수 있습니다."})},
  google(){work(async()=>{await run(db.auth.signInWithOAuth({provider:"google",options:{redirectTo:here,queryParams:{prompt:"select_account"}}}));return "구글 로그인 화면으로 이동합니다."})},
  tog(e){const x=st(e.k);work(async()=>{await run(db.from("students").update({active:!x.active}).eq("id",x.id).select().single());return `${x.sid} 학번을 ${x.active?"멈췄습니다. 기록은 그대로 남아 있습니다.":"다시 쓸 수 있게 했습니다."}`})},
  del(e){del=e.k;draw()},delno(){del="";draw()},
  delok(e){const n=st(e.k).sid;work(async()=>{await manage({action:"delete",id:e.k});del="";return `${n} 학생과 기록을 모두 삭제했습니다.`})},
  async copy(){const t=issued.filter(r=>r.email).map(r=>`${r.sid}\t${r.email}`).join("\n");try{await navigator.clipboard.writeText(t);note="복사했습니다."}catch{note="복사하지 못했습니다. 표를 직접 선택해 복사해 주세요."}draw()},
  slipno(){issued=null;note="";draw()},
  big(e){$("big").src=urls[e.p].u;$("view").showModal()},
  show(e){const s=subs.find(x=>x.id==e.k);sign(s.paths).then(()=>{const w=$("view");w.querySelectorAll("img:not(#big)").forEach(i=>i.remove());$("big").src=urls[s.paths[0]]?.u||"";for(const p of s.paths.slice(1)){const i=new Image();i.alt="제출한 캡처";i.src=urls[p]?.u||"";w.append(i)}w.showModal()}).catch(x=>{err=korean(x);draw(1)})},
  xls(){work(async()=>{await lib("lib/xlsx.mini.min.js");
    const a=stu.map(x=>{const A=got(x.id,"A");return {"학번":x.sid,"예방지도(시간)":x.p,"승인 강의 수":A.size,"승인 강의":names(A),"온라인 인정(시간)":+(secs(A)/3600).toFixed(2),"남은 시수(시간)":Math.ceil(left(x)/36-1e-9)/100,"대면 지도":x.f?"완료":"미완료","상태":state(x)[1]}});
    const b=subs.map(s=>({"학번":st(s.student_id)?.sid,"제출 시각":ktime(s.created_at),"강의":names(s.lecs),"강의 시간":mmss(secs(s.lecs)),"캡처 수":s.paths.length,"결과":T[s.status][1],"반려 이유":s.reason,"확인한 선생님":s.reviewer,"확인 시각":ktime(s.reviewed_at)})).sort((p,q)=>String(p["학번"]).localeCompare(String(q["학번"])));
    const w=XLSX.utils.book_new(),put=(r,n,c)=>{const h=XLSX.utils.json_to_sheet(r);h["!cols"]=c.map(x=>({wch:x}));XLSX.utils.book_append_sheet(w,h,n)};
    put(a,"학생별 요약",[10,14,12,24,16,16,10,12]);put(b,"제출 기록",[10,18,20,14,8,8,40,14,18]);
    save(new Blob([XLSX.write(w,{type:"array",bookType:"xlsx"})]),`최성보_기록_${kday()}.xlsx`);return "엑셀 파일을 내려받았습니다."})},
  zip(){work(async()=>{await lib("lib/jszip.min.js");const z=new JSZip();let n=0,bad=0;
    for(const s of subs)for(const [i,p] of s.paths.entries()){const r=await db.storage.from("captures").download(p);if(r.error)bad++;else{z.file(`${st(s.student_id)?.sid}/${s.day}_${names(s.lecs).replace(/, /g,"_")}_${T[s.status][1]}_${s.id}-${i+1}.jpg`,r.data);n++}}
    if(!n)throw Error(bad?"캡처를 내려받지 못했습니다.":"내려받을 캡처가 없습니다.");
    save(await z.generateAsync({type:"blob"}),`최성보_캡처_${kday()}.zip`);if(bad)throw Error(`${n}장은 받았지만 ${bad}장은 받지 못했습니다. 다시 시도해 주세요.`);return `캡처 ${n}장을 내려받았습니다.`})}
};
document.addEventListener("click",e=>{const b=e.target.closest("[data-a]");if(b&&!b.disabled)act[b.dataset.a](b.dataset)});
$("close").onclick=()=>$("view").close();
$("view").addEventListener("close",()=>{$("view").querySelectorAll("img:not(#big)").forEach(i=>i.remove());$("big").removeAttribute("src")});
document.addEventListener("change",async e=>{const t=e.target;
  if(t.id==="file"){const a=[...t.files];err=note="";try{for(const f of a){if(files.length>=5){err="캡처는 5장까지 올릴 수 있습니다.";break}files.push(await shrink(f))}}catch(x){err=korean(x)}draw(!!err)}
  else if(t.dataset.p){const v=Math.min(9,Math.max(0,+t.value||0)),x=st(t.dataset.p);work(async()=>{await run(db.from("student_admin").update({prev_hours:v}).eq("student_id",x.id).select().single());return `${x.sid} 예방지도를 ${v}시간으로 저장했습니다.`})}
  else if(t.dataset.f){const v=t.checked,x=st(t.dataset.f);work(async()=>{await run(db.from("student_admin").update({face:v}).eq("student_id",x.id).select().single());return `${x.sid} 대면 지도를 ${v?"완료":"미완료"}로 저장했습니다.`})}});
document.addEventListener("submit",e=>{e.preventDefault();const id=e.target.id;
  if(id==="login"){staffOpen=true;const u=$("uid").value.trim(),p=$("pw").value;work(async()=>{await run(db.auth.signInWithPassword({email:staffMail(u),password:p}));await who()},1).then(()=>{if(!me&&$("uid"))$("uid").value=u})}
  else if(id==="newpw"){const o=$("p0")?.value,p=$("p1").value,q=$("p2").value;work(async()=>{
    if(p!==q)throw Error("두 비밀번호가 서로 다릅니다.");
    if(!/[a-zA-Z]/.test(p)||!/\d/.test(p))throw Error("영문과 숫자를 섞어 주세요.");
    if(o!==undefined){const r=await db.auth.signInWithPassword({email:me.email,password:o});if(r.error)throw Error("지금 비밀번호가 맞지 않습니다.")}
    await manage({action:"password",password:p});
    await run(db.auth.signInWithPassword({email:me.email,password:p}));changing=false;await who();return "비밀번호를 바꿨습니다."},1)}
  else if(id==="add"){const a=[...new Set($("sids").value.split(/[\s,]+/).filter(Boolean))];work(async()=>{issued=(await manage({action:"add",sids:a})).results;return `${issued.filter(r=>r.email).length}명을 추가했습니다.`},1)}
});
// 구글에서 돌아왔을 때 주소에 붙은 코드로 로그인을 마무리함
async function back(){
  const q=new URLSearchParams(location.search),h=new URLSearchParams(location.hash.slice(1)),v=k=>q.get(k)||h.get(k),code=q.get("code");
  if(code||v("error"))history.replaceState(null,"",location.pathname);
  if(v("error")){console.error(v("error_code"),v("error_description"));
    throw Error(/signup/i.test(v("error_code")+v("error_description"))?NOACC:"구글 로그인을 마치지 못했습니다. 다시 해 보고, 계속 안 되면 화면을 캡처해 수학 선생님께 보여 주세요.")}
  if(code)await run(db.auth.exchangeCodeForSession(code));
}
(async()=>{if(ready){try{await back();await who();await load()}catch(e){console.error(e);err=korean(e)}}draw()})();
