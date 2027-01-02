(function(root){
// count is the managed range. total preserves the register's figure when it differs.
const LINES=[
  {id:'sinnamwon-uiryeong',name:'345KV 신남원-의령',count:136},
  {id:'sabong-gaeyang',name:'154KV 사봉-개양',count:57,total:56},
  {id:'sacheon-gaeyang',name:'154KV 사천-개양',start:6,end:86,count:81,total:86},
  {id:'uiryeong-sincheongyangsu',name:'의령-산청양수',count:130},
  {id:'uiryeong-hadongthermal',name:'의령-하동화력',count:152},
  {id:'hadong-gaeyang',name:'하동-개양',count:108},
  {id:'jinju-gaeyang',name:'진주-개양',count:15},
  {id:'gwangyang-hadongthermal',name:'광양-하동화력',count:25,fixedConductorCount:4},
  {id:'hadong-namhae',name:'하동-남해',count:113},
  {id:'taegeum-branch',name:'태금분기',count:17},
  {id:'uiryeong-hamyang',name:'의령-함양',count:132},
  {id:'uiryeong-ihyeon',name:'의령-이현',count:64},
  {id:'gwangyang-hadong',name:'광양-하동',count:36},
  {id:'hapcheon-hydro',name:'합천수력',count:35},
  {id:'uiryeong-dongjinju',name:'의령-동진주',count:73},
  {id:'dongjinju-jinju',name:'동진주-진주',count:4},
  {id:'hamyang-geochang',name:'함양-거창',count:73},
  {id:'sancheong-branch',name:'산청분기',count:17},
  {id:'hadong-hadongthermal',name:'하동-하동화력',count:63},
  {id:'geochang-hapcheon',name:'거창-합천',count:82},
  {id:'ssangrim-hapcheon',name:'쌍림-합천',count:35}
];
const lineCollator=new Intl.Collator('ko-KR',{numeric:true,sensitivity:'base'});
function sortedLines(lines=LINES){
  const nameOf=line=>line.name.replace(/^\s*\d+\s*kV\s*/i,'').trim();
  return [...lines].sort((a,b)=>lineCollator.compare(nameOf(a),nameOf(b))||
    lineCollator.compare(a.name,b.name)||lineCollator.compare(a.id,b.id));
}
const DAMPER_KEYS=['damper1Supply','damper1Load','damper2Supply','damper2Load'];
function poleType(value){
  const name = value?.trim();
  if(name==='관형철탑') return '관형주';
  if(name==='강관철탑') return '강관주';
  return name==='관형주' || name==='강관주' ? name : '';
}
// Approximate proportions of figures (a) and (c), measured from the base on a 100-unit scale.
const tubularPoleProfile = {
  arms:[[58.5,12],[71.5,15],[84,11.5]],
  radius:height=>3.1-.024*height,
  rise:2.2,
  tipLength:3.2
};
const steelPoleProfile = {
  joints:[21,40,62],
  showExample:s=>poleType(s.towerType)==='강관주' && s.towerCircuitCount!==4 && !s.insulatorType && !s.stringCount,
  arms:[[58,14],[71,18],[84,14]],
  radius:height=>3.2-.021*height
};
function stringLabel(record){
  if(record.stringArrangement==='V') return 'V조';
  return record.stringCount ? record.stringCount+'련' : '';
}
const conductorLabel=n=>({1:'단도체 (1도체)',2:'복도체 (2도체)',4:'4도체'})[n]||'';
function suspensionDefaults(r){
  if(r?.insulatorType!=='현수')return {};
  const both=(a,b)=>a!==undefined&&b!==undefined&&JSON.stringify(a)===JSON.stringify(b)?a:undefined;
  const a=r.insulatorDates?.supply,b=r.insulatorDates?.load;
  return {
    count:r.stringArrangement==='V'?'V':r.stringSides?both(r.stringSides.supply,r.stringSides.load):r.stringCount,
    date:r.suspensionUnified?r.suspensionDate:both(a,b)??(!a&&!b&&r.insulatorYear?{year:r.insulatorYear}:undefined),
    maker:r.suspensionUnified?r.suspensionMaker:both(r.insulatorMakers?.supply,r.insulatorMakers?.load)
  };
}
function validSuspension(r){
  if(r.suspensionUnified===undefined&&r.suspensionDate===undefined&&r.suspensionMaker===undefined)return true;
  return r.part==='애자련'&&r.insulatorType==='현수'&&r.suspensionUnified===true&&
    (r.suspensionDate===undefined||validInsulatorDates({supply:r.suspensionDate}))&&
    (r.suspensionMaker===undefined||validInsulatorKinds({supply:r.suspensionMaker}));
}
function insulatorLayoutLabel(record){
  const values=record.stringSides?['전원측 '+(record.stringSides.supply?record.stringSides.supply+'련':'미확인'),'부하측 '+(record.stringSides.load?record.stringSides.load+'련':'미확인')]:[];
  const old=stringLabel(record);
  if(old)values.push(record.suspensionUnified?old:'기존 '+old+' (방향 미지정)');
  if(conductorLabel(record.conductorCount))values.push(conductorLabel(record.conductorCount));
  return values.join(' · ');
}
function validStrings({insulatorType,stringCount,stringArrangement,stringSides,conductorCount}){
  if(conductorCount!==undefined&&![1,2,4].includes(conductorCount))return false;
  if(stringSides!==undefined&&(!stringSides||typeof stringSides!=='object'||Array.isArray(stringSides)||!Object.keys(stringSides).length||!Object.entries(stringSides).every(([key,count])=>['supply','load'].includes(key)&&[1,2].includes(count))))return false;
  if(insulatorType && !CHOICES['애자련'].includes(insulatorType)) return false;
  if(stringArrangement!==undefined){
    return stringArrangement==='V' && insulatorType==='현수' && stringCount===2;
  }
  return stringCount===undefined || [1,2].includes(stringCount) || (stringCount===3 && insulatorType==='내장');
}
const LAMP_KEYS=['upperSupply','upperLoad','lowerSupply','lowerLoad'];
const specialAviationLayout=(lineId,tower)=>lineId==='uiryeong-hadongthermal'&&Number(tower)===85;
const SPECIAL_LAMP_SLOTS=[["special-1-center", "1단 중앙"], ["special-2-left", "2단 전원측"], ["special-2-right", "2단 부하측"], ["special-3-left", "3단 전원측"], ["special-3-right", "3단 부하측"], ["special-4-left", "4단 전원측"], ["special-4-right", "4단 부하측"]];
const SPECIAL_LAMP_KEYS=SPECIAL_LAMP_SLOTS.map(([key])=>key);
const specialLampLabel=key=>SPECIAL_LAMP_SLOTS.find(([position])=>position===key)?.[1];
const specialLampClass=intensity=>({'저광도':'specialLampLow','중광도':'specialLampMedium','고광도':'specialLampHigh'})[intensity]||'specialLampUnknown';
const isSpecialLampRecord=r=>r?.part==='항공등'&&specialAviationLayout(r.lineId,r.tower);
// Schematic-only one-tower override: unknown intensity remains unknown.
function specialAviationLamps(state){
  if(!state.specialAviationLayout)return [];
  const known=['고광도','중광도','저광도'];
  const units=state.lampUnits||{};
  const recorded=[...new Set(Object.values(units).filter(v=>known.includes(v)))];
  const uniform=recorded.length===1?recorded[0]:(!recorded.length&&known.includes(state.lightIntensity)?state.lightIntensity:undefined);
  return [[0],[ -1,1],[-1,1],[-1,1]].flatMap((sides,row)=>sides.map(side=>({key:'special-'+(row+1)+'-'+(side===0?'center':side<0?'left':'right'),row,side,intensity:state.specialLampUnits?(state.specialLampUnits['special-'+(row+1)+'-'+(side===0?'center':side<0?'left':'right')]||'미등록'):uniform||'미등록'})));
}
const lampIntensity=(units)=>['고광도','중광도','저광도'].find(v=>LAMP_KEYS.some(k=>units?.[k]===v))||'';
const validNumbers=g=>['1','2'].includes(g.leftNo)&&['1','2'].includes(g.rightNo)&&g.leftNo!==g.rightNo;
const sharedPart=p=>['철탑 기본정보','철탑 전경','철탑 번호찰','표시찰','기초','S.B 댐퍼','스페이서','추락방지장치','가공지선','지형','부지','항공등','항공구','피뢰기','애자련'].includes(p);
const PARTS=['특이사항','진입로','철탑 기본정보','철탑 전경','철탑 번호찰','표시찰','기초','S.B 댐퍼','스페이서','추락방지장치','가공지선','애자련','피뢰기','항공구','항공등','지형','부지'];
const CHOICES={'피뢰기':['#1','#2'],'항공등':['고광도','중광도','저광도'],'애자련':['내장','현수'],'지형':['산악지','논','밭','도심지','비닐하우스단지'],'추락방지장치':['일체형','돼지꼬리']};
const checklistFields={'지형':'terrains','추락방지장치':'fallProtectionTypes'};
function checkedValues(part,record){
  return record?.[checklistFields[part]]??(part==='지형'&&record?.terrain?[record.terrain]:[]);
}
const migrate=r=>({...r,lineId:r.lineId||LINES[0].id,land:Array.isArray(r.land)?r.land.map(value=>value==='칡밭'?'칡넝쿨':value):r.land});
function latest(records,lineId,tower,part){let found;for(const record of records)if(record.lineId===lineId&&record.tower===tower&&record.part===part&&(!found||Date.parse(record.createdAt)>Date.parse(found.createdAt)))found=record;return found;}
function groundCircuit(side,oneSide){
  return ['left','right'].includes(side)&&['left','right'].includes(oneSide)?(side===oneSide?'#1':'#2'):'';
}
function groundLabel(g,oneSide){
  if(!g)return '미등록';
  if(g.count===1)return '1조 · 중앙 '+g.single;
  const label=side=>[side==='left'?'좌':'우',groundCircuit(side,oneSide),g[side]].filter(Boolean).join(' ');
  return '2조 · '+label('left')+' / '+label('right');
}
function validGround(g){return !!g&&g.direction==='1호→2호 정방향'&&(g.count===1?['좌측','중앙','우측'].includes(g.position)&&['OPGW','GW'].includes(g.single):g.count===2&&['OPGW','GW'].includes(g.left)&&['OPGW','GW'].includes(g.right));}
const ARRESTER_SIDES=[1,2].flatMap(n=>[
  {id:'arrester'+n+'Supply',circuit:'#'+n,label:'전원측'},
  {id:'arrester'+n+'Load',circuit:'#'+n,label:'부하측'}
]);
const ARC_FITTING_KEYS=['horn1','ring1','horn2','ring2'];
function arresterPresence(record,n){
  return record?.arresterPresence?.[n]??(arresterLocations(record).includes('#'+n)?'yes':'');
}
function protectionType(arrester,insulator,n){
  if(arrester?.status==='초기화')return '';
  const saved=arrester?.protectionTypes?.[n];
  if(saved)return saved;
  const hasArrester=arresterPresence(arrester,n)==='yes';
  const hasArc=!arrester?.ignoreLegacyArc&&['horn','ring'].some(key=>insulator?.arcFittings?.[key+n]==='yes');
  return hasArrester&&hasArc?'conflict':hasArrester?'arrester':hasArc?'arc':'';
}
const protectionNames={arrester:'피뢰기',arc:'아킹혼·아킹링',none:'미취부',unknown:'미확인',conflict:'기존 두 종류 확인 필요'};
function protectionSide(record,id){
  if(record?.status==='초기화')return '';
  return record?.protectionSides?.[id]??(record?.arresterSides?.includes(id)?'arrester':'');
}
function protectionSideLabel(record,n){
  const sides=ARRESTER_SIDES.filter(s=>s.circuit==='#'+n);
  if(!sides.some(s=>record?.protectionSides?.[s.id]))return '';
  return '#'+n+' '+sides.map(s=>{
    const value=protectionSide(record,s.id);
    const count=record?.arresterCounts?.[s.id];
    return s.label+' '+(protectionNames[value]||'미확인')+(value==='arrester'&&count!==undefined?' '+count+'개':'');
  }).join(' · ')+(arresterLocations(record).includes('#'+n)&&!sides.some(s=>protectionSide(record,s.id)==='arrester')?' (기존 피뢰기 방향 미지정)':'');
}
function arcFittingLabel(record){
  return [1,2].flatMap(n=>{
    const values=[['horn','아킹혼'],['ring','아킹링']].flatMap(([key,label])=>{
      const value=record?.arcFittings?.[key+n];
      return value?[label+' '+(value==='yes'?'있음':'없음')]:[];
    });
    return values.length?['#'+n+' '+values.join(' · ')]:[];
  }).join(' / ');
}
function arresterLabel(record){
  const circuits=arresterLocations(record);
  return ['#1','#2'].map(circuit=>{
    const perSide=protectionSideLabel(record,Number(circuit.slice(1)));
    if(perSide)return perSide;
    const sides=ARRESTER_SIDES.filter(s=>s.circuit===circuit);
    const labels=sides.flatMap(s=>{
      const count=record.arresterCounts?.[s.id];
      if(count!==undefined)return [s.label+' '+count];
      return record.arresterSides?.includes(s.id)?[s.label]:[];
    });
    if(circuits.includes(circuit)&&!sides.some(s=>record.arresterSides?.includes(s.id)))labels.push('방향 미지정');
    const n=Number(circuit.slice(1));
    if(record?.protectionTypes?.[n]==='arc')return circuit+' 아킹혼·아킹링';
    if(record?.protectionTypes?.[n]==='arrester')return circuit+' 피뢰기'+(labels.length?' · '+labels.join(' · '):'');
    if(arresterPresence(record,n)==='no')return circuit+' 없음';
    return labels.length?circuit+' '+labels.join(' · '):'';
  }).filter(Boolean).join(' / ')||(record?.arresterPresence?'미확인':'미설치');
}
function arresterLocations(record){return record?.arresterCircuits??(record?.arresterCircuit?[record.arresterCircuit]:[]);}
function validBallCircuits(rows,total){
  if(!Array.isArray(rows)||rows.length!==2)return false;
  if(!rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&
    (row.count===undefined||Number.isInteger(row.count)&&row.count>=0&&row.count<=100)&&
    ['','white','orange'].includes(row.color)&&[undefined,'','yes','no'].includes(row.presence)))return false;
  const complete=rows.every(row=>row.count!==undefined);
  return complete?total===rows[0].count+rows[1].count&&total<=100:total===undefined;
}
function ballLabel(record){
  const total=Number.isInteger(record.ballCount)?record.ballCount+'개':'';
  if(!record.ballCircuits)return total?(record.ballCount?total+' · 회선별 미지정':total):'미확인';
  const labels=record.ballCircuits.flatMap((row,i)=>{
    const fields=[row.presence==='yes'?'유':row.presence==='no'?'무':'',row.count===undefined?'':row.count+'개',row.color==='white'?'흰색':row.color==='orange'?'주황색':''].filter(Boolean);
    return fields.length?['#'+(i+1)+' '+fields.join(' ')]:[];
  });
  return [total,...labels].filter(Boolean).join(' · ')||'미확인';
}
const INSULATOR_SIDES=[['supply','전원측'],['load','부하측']];
function parseInsulatorYearMonth(value){
  const match=/^(\d{4})(?:\.(\d{1,2}))?$/.exec(value);
  if(!match)return;
  const year=Number(match[1]),month=match[2]===undefined?undefined:Number(match[2]);
  if(year<1900||year>9999||(month!==undefined&&(month<1||month>12)))return;
  return month===undefined?{year}:{year,month};
}
function validInsulatorDates(dates){
  return !!dates&&typeof dates==='object'&&!Array.isArray(dates)&&Object.entries(dates).every(([side,d])=>
    ['supply','load'].includes(side)&&d&&typeof d==='object'&&!Array.isArray(d)&&
    Object.keys(d).every(key=>['year','month'].includes(key))&&Number.isInteger(d.year)&&d.year>=1900&&d.year<=9999&&
    (d.month===undefined||Number.isInteger(d.month)&&d.month>=1&&d.month<=12));
}
function validInsulatorKinds(kinds){
  return !!kinds&&typeof kinds==='object'&&!Array.isArray(kinds)&&Object.keys(kinds).length>0&&Object.entries(kinds).every(([side,kind])=>
    INSULATOR_SIDES.some(([key])=>key===side)&&typeof kind==='string'&&kind.trim().length>0&&kind.length<=60&&!/[\x00-\x1f\x7f]/.test(kind));
}
function insulatorDateLabel(r,withKinds=false){
  if(r?.suspensionUnified){
    const d=r.suspensionDate;
    return [d?.year?d.year+'년'+(d.month?' '+d.month+'월':''):'',withKinds&&r.suspensionMaker?'제조사: '+r.suspensionMaker:''].filter(Boolean).join(' · ');
  }
  const values=INSULATOR_SIDES.flatMap(([key,name])=>{
    const d=r?.insulatorDates?.[key];
    const date=d?.year?d.year+'년'+(d.month?' '+d.month+'월':''):'';
    const maker=withKinds?r?.insulatorMakers?.[key]:'';
    const legacy=withKinds?r?.insulatorKinds?.[key]:'';
    const info=[date,maker?'제조사: '+maker:'',legacy?'기존 종류: '+legacy:''].filter(Boolean).join(' · ');
    return info?[name+' '+info]:[];
  });
  if(r?.insulatorYear)values.push('기존 '+r.insulatorYear+'년 (방향 미지정)');
  return values.join(' / ');
}
const insulatorInfoLabel=r=>insulatorDateLabel(r,true);
function label(r,oneSide){if(!r)return '미등록';if(r.status==='초기화')return '미등록 (초기화)';if(['기초','철탑 전경'].includes(r.part))return r.photos?.length?'사진 '+r.photos.length+'장':'미등록';if(r.part==='표시찰')return ['dangerSign','nationalSign','tagSign'].map((key,i)=>['위험표시찰','국가지점 번호찰','태그 사진'][i]+' '+(r.photoPositions||[]).filter(value=>value===key).length+'장').join(' · ');if(r.part==='철탑 번호찰')return r.photos?.length?'사진 '+r.photos.length+'장':'사진 없음';if(r.part==='피뢰기')return arresterLabel(r);if(r.part==='스페이서')return r.spacerCount===undefined?'미등록':r.spacerCount+'개';if(r.part==='S.B 댐퍼'){
  if(!DAMPER_KEYS.some(key=>r[key]!==undefined))return r.damperCount===undefined?'미등록':'기존 '+r.damperCount+'개 (위치 미지정)';
  const count=key=>r[key]===undefined?'미확인':r[key]+'개';
  return [1,2].map(n=>'#'+n+' 전원측 '+count('damper'+n+'Supply')+' / 부하측 '+count('damper'+n+'Load')).join(' · ');
}if(r.part==='철탑 기본정보')return [r.spacerCount===undefined?'':'스페이서 '+r.spacerCount+'개',r.towerCircuitCount?r.towerCircuitCount+'회선':'',r.towerCircuitCount===4?'상부 '+(r.pairedLines?.upper||'미지정')+' / 하부 '+(r.pairedLines?.lower||'미지정'):'',r.towerType,r.towerPaintColor?'도장 '+r.towerPaintColor:'',r.towerHeight?r.towerHeight+' m':''].filter(Boolean).join(' · ')||'미등록';if(r.part==='가공지선')return groundLabel(r.groundWires,oneSide)+groundCounts(r)+(r.opgwBoxInstalled===undefined?'':' · OPGW 제어함 '+(r.opgwBoxInstalled?'설치':'미설치'));if(r.part==='항공구')return ballLabel(r);if(r.part==='항공등'&&isSpecialLampRecord(r)&&r.specialLampUnits)return SPECIAL_LAMP_SLOTS.map(([key,name])=>name+' '+(r.specialLampUnits[key]||'미확인')).join(' · ');if(r.part==='항공등')return r.lampUnits?['상부','하부'].map((p,i)=>p+' 전원 '+(r.lampUnits[LAMP_KEYS[i*2]]||'미확인')+' / 부하 '+(r.lampUnits[LAMP_KEYS[i*2+1]]||'미확인')).join(' · '):r.lightIntensity||'광도 미등록';if(r.part==='애자련')return (r.insulatorType||'형태 미등록')+' · '+(insulatorLayoutLabel(r)||'련수 미등록')+(insulatorInfoLabel(r)?' · '+insulatorInfoLabel(r):'')+(r.insulatorDiscs?' · 1련당 '+r.insulatorDiscs+'장':'')+(arcFittingLabel(r)?' · '+arcFittingLabel(r):'')+[1,2].map(i=>r['supportCount'+i]?' · #'+i+' 점퍼지지애자 '+r['supportCount'+i]+'조':'').join('')+(r.supportInsulatorCount?' · 점퍼지지애자 '+r.supportInsulatorCount+'조 (회선 미지정)':'');if(r.part==='추락방지장치'){
  const positions=r.fallProtectionPositions||[];
  return [...checkedValues(r.part,r),...(positions.length?['위치 '+positions.join('·')]:[])].join(' · ')||'미등록';
}if(checklistFields[r.part])return checkedValues(r.part,r).join(' · ')||'미등록';return r.land?.join(', ')||'미등록';}
const GROUND_KEYS=DAMPER_KEYS.map(key=>'groundD'+key.slice(1));
function groundCounts(r){
  return [1,2].flatMap(n=>{
    const key='groundDamper'+n;
    return [['Supply','전원측'],['Load','부하측'],['','방향 미지정']]
      .filter(([suffix])=>r[key+suffix]!==undefined)
      .map(([suffix,title])=>' · #'+n+' '+title+' 댐퍼 '+r[key+suffix]+'개');
  }).join('');
}
/* Rendering-only interpretation of stored protection choices; no write or migration. */
function arcGeometry(state,circuit){
  const n=Number(circuit.slice(1));
  const sides=ARRESTER_SIDES.filter(s=>s.circuit===circuit);
  const explicit=sides.filter(s=>state.protectionSides?.[s.id]==='arc').map(s=>({direction:s.id.endsWith('Supply')?'Supply':'Load',horn:true,ring:true}));
  if(explicit.length)return explicit;
  if(sides.some(s=>state.protectionSides?.[s.id]))return [];
  const horn=!state.ignoreLegacyArc&&state.arcFittings?.['horn'+n]==='yes';
  const ring=!state.ignoreLegacyArc&&state.arcFittings?.['ring'+n]==='yes';
  if(state.protectionTypes?.[n]==='arc')return [{direction:'',horn:true,ring:true}];
  if(!state.arresterCircuits?.includes(circuit)&&(horn||ring))return [{direction:'',horn,ring}];
  return [];
}
// Class names match the documented standard type codes only. Visual proportions are illustrative.
function towerDesignClass(value){
  const code=String(value??'').trim().toUpperCase();
  if(['A','F','SF'].includes(code))return {code,label:'직선',profile:'slender'};
  if(['BA','BB','C','E','D','TC'].includes(code))return {code,label:code==='TC'?'각도(C형 설계조건 참조)':'각도',profile:'angle'};
  if(['BUA','BUB','CU','EU','DU'].includes(code))return {code,label:'보강',profile:'reinforced'};
  if(code==='D0')return {code,label:'인류',profile:'terminal'};
}
// 2023 가공송전 현장가이드북, 설계기준의 표준철탑 설계조건 (345kV 이하).
// slope: 주주재기울기(Double Slope, %), waist: 최하단암 위치 탑체폭(m).
const TOWER_DESIGN={
  A:{angle:'1°',slope:18,waist:{154:1.5,345:2.8}},SF:{angle:'3°',slope:18,waist:{154:1.7,345:2.9}},
  F:{angle:'3°',slope:18,waist:{154:1.5,345:2.8}},BA:{angle:'10°',slope:20,waist:{154:1.7,345:3}},
  BB:{angle:'20°',slope:20,waist:{154:1.7,345:3}},C:{angle:'30°',slope:23,waist:{154:1.7,345:3.4}},
  E:{angle:'40°',slope:23,waist:{154:1.7,345:3.4}},D:{angle:'60°',slope:26,waist:{154:1.7,345:4}},
  D0:{angle:'인류',slope:26,waist:{154:1.7,345:4}}
};
function towerDesign(value){
  const code=towerDesignClass(value)?.code;
  return TOWER_DESIGN[code==='TC'?'C':code];
}
// Unknown voltage falls back to the bundle: four conductors are only listed for 345kV.
function designVoltage(s){return [154,345].includes(s.lineVoltage)?s.lineVoltage:s.conductorCount===4?345:154;}
// Model units per metre, after the guide's overall heights (154kV 33.3m, 345kV 50.3m).
// Four-circuit heights are not in the guide, so that scale is illustrative.
function towerProportions(s){
  const kv=designVoltage(s),four=s.towerCircuitCount===4,unit=100/(kv===345?(four?75:50.3):(four?50:33.3));
  // Reinforced types have no row in the table: draw them like the matching angle type.
  const code=towerDesignClass(s.towerType)?.code;
  const row=towerDesign(s.towerType)||TOWER_DESIGN[{BUA:'BA',BUB:'BB',CU:'C',EU:'E',DU:'D'}[code]]||TOWER_DESIGN.BA;
  return {kv,unit,slope:row.slope/200,waist:row.waist[kv]*unit/2};
}
// 애자장치 기준: 표준 장수, 연결길이(m), 애자 높이와 직경(m).
function insulatorAssembly(s){
  const kv=designVoltage(s),tension=s.insulatorType==='내장',n=s.conductorCount||2;
  const strings=s.stringSides?Math.max(s.stringSides.supply||0,s.stringSides.load||0):s.stringCount||1;
  if(kv===345&&n===4)return tension?{discs:16,length:5.6,pitch:.195,diameter:.32}:{discs:18,length:4.28,pitch:.17,diameter:.28};
  // The guide gives the 20-disc count for 345kV two-bundle strings, not their overall length.
  if(kv===345)return {discs:20,length:tension?4.2:3.9,pitch:.146,diameter:.254};
  const length=tension?(n===1?(strings>1?2.8:2.35):2.95):(n===1?(strings>1?2.55:2.1):(strings>1?2.6:2.45));
  return {discs:12,length,pitch:.146,diameter:.254};
}
function recordedDiscs(s){return Number.isInteger(s.insulatorDiscs)&&s.insulatorDiscs>0&&s.insulatorDiscs<=999?s.insulatorDiscs:undefined;}
function visualDiscs(s,fallback){return Math.min(60,recordedDiscs(s)??fallback);}
function damperSummary(s){return DAMPER_KEYS.filter(key=>Number.isInteger(s[key])&&s[key]>=0).map(key=>({key,label:'#'+key[6]+' '+(key.endsWith('Supply')?'전원측':'부하측'),count:s[key]}));}
function scene(records,lineId,tower,lineConductor){const strings=latest(records,lineId,tower,'애자련');const lamp=latest(records,lineId,tower,'항공등');const info=latest(records,lineId,tower,'철탑 기본정보');const plate=latest(records,lineId,tower,'철탑 번호찰');const balls=latest(records,lineId,tower,'항공구');const arrester=latest(records,lineId,tower,'피뢰기');const damper=latest(records,lineId,tower,'S.B 댐퍼');return {insulatorDiscs:strings?.status==='초기화'?undefined:strings?.insulatorDiscs,...(damper?.status==='등록'?Object.fromEntries(['damperCount',...DAMPER_KEYS].filter(k=>Number.isInteger(damper[k])).map(k=>[k,damper[k]])):{}),specialAviationLayout:specialAviationLayout(lineId,tower),supportCount1:strings?.supportCount1,supportCount2:strings?.supportCount2,activeLineName:LINES.find(line=>line.id===lineId)?.name,arresterRegistered:!!arrester&&arrester.status!=='초기화',arresterCircuits:arresterLocations(arrester),arresterSides:arrester?.arresterSides,arresterCounts:arrester?.arresterCounts,protectionSides:arrester?.status==='초기화'?undefined:arrester?.protectionSides,protectionTypes:arrester?.status==='초기화'?undefined:arrester?.protectionTypes,ignoreLegacyArc:arrester?.status==='초기화'||arrester?.ignoreLegacyArc,arcFittings:strings?.status==='초기화'?undefined:strings?.arcFittings,towerNumberPlate:plate?.towerNumberPlate??info?.towerNumberPlate,towerCircuitCount:info?.towerCircuitCount,pairedLines:info?.pairedLines,towerPaintColor:info?.towerPaintColor,towerType:info?.towerType,towerHeight:info?.towerHeight,groundWires:latest(records,lineId,tower,'가공지선')?.groundWires,ballCount:balls?.ballCount,ballCircuits:balls?.ballCircuits,lampUnits:lamp?.lampUnits,specialLampUnits:lamp?.specialLampUnits,lampSides:lamp?.lampSides,lightIntensity:lamp?.lampUnits?lampIntensity(lamp.lampUnits):lamp?.lightIntensity||'',insulatorYear:strings?.insulatorYear,insulatorDates:strings?.insulatorDates,insulatorKinds:strings?.insulatorKinds,insulatorMakers:strings?.insulatorMakers,suspensionUnified:strings?.suspensionUnified,suspensionDate:strings?.suspensionDate,suspensionMaker:strings?.suspensionMaker,insulatorType:strings?.insulatorType||'',stringCount:strings?.stringCount,stringArrangement:strings?.stringArrangement,stringSides:strings?.stringSides,conductorCount:[1,2,4].includes(lineConductor)?lineConductor:strings?.conductorCount,terrain:checkedValues('지형',latest(records,lineId,tower,'지형')).join(' · ')};}
function validate(data){if(data?.format!=='tower-ledger'||![1,2,3,4,5].includes(data.version)||!Array.isArray(data.records))throw Error('지원하지 않는 백업 형식입니다.');const ids=new Set();const records=data.records.map(r=>{if(data.version<3)r=migrate(r);const line=LINES.find(l=>l.id===r?.lineId);if(!line||typeof r.id!=='string'||!r.id||ids.has(r.id)||(r.part==='선로 특이사항'?r.tower!==undefined:(!Number.isInteger(r.tower)||r.tower<(line.start??1)||r.tower>(line.end??line.count)||!PARTS.includes(r.part)))||typeof r.note!=='string'||r.note.length>3000||!Array.isArray(r.land)||!r.land.every(v=>['도심지','칡밭','칡넝쿨','산지','농경지','기타','싸리대','논','잡풀','갈대','대나무','아카시아','두룹','고사리'].includes(v))||!Array.isArray(r.photos)||r.photos.length>(isSpecialLampRecord(r)?15:8)||!r.photos.every(v=>typeof v==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(v))||typeof r.createdAt!=='string'||!Number.isFinite(Date.parse(r.createdAt)))throw Error('백업 기록이 올바르지 않습니다.');if(r.part==='진입로'&&r.status!=='초기화'){
  if(!Array.isArray(r.points)||!r.points.length||!r.points.every(p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180&&Number.isFinite(p.time)))throw Error('진입로 좌표를 확인해주세요.');
}if(r.photoAppliedAt!==undefined&&(!Array.isArray(r.photoAppliedAt)||r.photoAppliedAt.length!==r.photos.length||!r.photoAppliedAt.every(value=>typeof value==='string'&&Number.isFinite(Date.parse(value)))))throw Error('사진 적용시간이 올바르지 않습니다.');if(r.photoPositions!==undefined&&(!Array.isArray(r.photoPositions)||r.photoPositions.length!==r.photos.length||!r.photoPositions.every(value=>['general','dangerSign','nationalSign','tagSign','upperSupply','upperLoad','middleSupply','middleLoad','lowerSupply','lowerLoad','upperCommon','middleCommon','lowerCommon','foundationOverall','foundationA','foundationB','foundationC','foundationD','groundSingleSupply','groundSingleCenter','groundSingleLoad','ground1Supply','ground1Center','ground1Load','ground2Supply','ground2Center','ground2Load','groundControlBox'].includes(value)||(isSpecialLampRecord(r)&&SPECIAL_LAMP_KEYS.includes(value)))))throw Error('사진 위치 정보가 올바르지 않습니다.');for(const [field,p] of [['lightIntensity','항공등'],['insulatorType','애자련'],['terrain','지형']])if(r[field]!==undefined&&r[field]!==''&&!CHOICES[p].includes(r[field]))throw Error('선택값이 올바르지 않습니다.');if(r.fallProtectionPositions!==undefined){
  const positions=r.fallProtectionPositions;
  if(!Array.isArray(positions)||!positions.every(value=>['A','B','C','D'].includes(value))||new Set(positions).size!==positions.length)throw Error('수직추락방지장치 설치 위치를 확인해주세요.');
}for(const [part,field] of Object.entries(checklistFields)){
  const values=r[field];
  if(values!==undefined&&(!Array.isArray(values)||new Set(values).size!==values.length||!values.every(value=>CHOICES[part].includes(value))))throw Error(part+' 체크값을 확인해주세요.');
}if(r.ballCount!==undefined&&(!Number.isInteger(r.ballCount)||r.ballCount<0||r.ballCount>100))throw Error('항공장애표시구 개수는 0~100개입니다.');if(((r.stringSides!==undefined||r.conductorCount!==undefined)&&r.part!=='애자련')||!validStrings(r)||!validSuspension(r) || (data.version<5 && r.stringCount===3))throw Error('애자련 형태와 배치를 확인해주세요.');for(const count of [r.supportCount1,r.supportCount2]){
  if(count!==undefined&&![1,2,3,4].includes(count))throw Error('회선별 점퍼지지애자는 1~4조입니다.');
}
for(const key of ['damperCount',...DAMPER_KEYS])if(r[key]!==undefined&&(!Number.isInteger(r[key])||r[key]<0||r[key]>5))throw Error('S.B 댐퍼는 0~5개입니다.');
if((r.part==='스페이서'&&r.status!=='초기화'&&r.spacerCount===undefined)||(r.spacerCount!==undefined&&(!Number.isSafeInteger(r.spacerCount)||r.spacerCount<0)))throw Error('스페이서 개수를 확인해주세요.');
if(r.supportInsulatorCount!==undefined&&![1,2,3,4].includes(r.supportInsulatorCount))throw Error('점퍼지지애자는 1조~4조입니다.');for(const value of [r.groundDamper1,r.groundDamper2,...GROUND_KEYS.map(key=>r[key])]){
  if(value!==undefined&&(!Number.isSafeInteger(value)||value<0))throw Error('가공지선 댐퍼 개수를 확인해주세요.');
}if(r.opgwBoxInstalled!==undefined&&typeof r.opgwBoxInstalled!=='boolean')throw Error('OPGW 제어함 설치 여부를 확인해주세요.');if(r.groundWires!==undefined&&!validGround(r.groundWires))throw Error('가공지선 구성과 방향을 확인해주세요.');if(data.version===4&&r.part==='가공지선'&&!validGround(r.groundWires))throw Error('가공지선 정보가 없습니다.');if(r.groundWires?.count===2&&(r.groundWires.leftNo||r.groundWires.rightNo)&&!validNumbers(r.groundWires))throw Error('가공지선 번호를 확인해주세요.');if(r.specialLampUnits!==undefined&&(!isSpecialLampRecord(r)||!r.specialLampUnits||Object.keys(r.specialLampUnits).length!==7||!SPECIAL_LAMP_KEYS.every(k=>['','미설치',...CHOICES['항공등']].includes(r.specialLampUnits[k]))))throw Error('85호 항공장애등 광도를 확인해주세요.');if(r.lampUnits&&(!LAMP_KEYS.every(k=>['','미설치',...CHOICES['항공등']].includes(r.lampUnits[k]))))throw Error('항공장애등 광도를 확인해주세요.');for(const [v,min,max] of [[r.insulatorYear,1900,9999],[r.insulatorDiscs,1,999]])if(v!==undefined&&(!Number.isInteger(v)||v<min||v>max))throw Error('애자련 연도와 장수를 확인해주세요.');if(r.insulatorMakers!==undefined&&(r.part!=='애자련'||!validInsulatorKinds(r.insulatorMakers)))throw Error('전원측·부하측 애자 제조사를 확인해주세요.');if(r.insulatorKinds!==undefined&&(r.part!=='애자련'||!validInsulatorKinds(r.insulatorKinds)))throw Error('전원측·부하측 애자 종류를 확인해주세요.');if(r.insulatorDates!==undefined&&(r.part!=='애자련'||!validInsulatorDates(r.insulatorDates)))throw Error('전원측·부하측 애자 연월을 확인해주세요.');if(r.circuit!==undefined&&![1,2].includes(r.circuit))throw Error('회선 번호를 확인해주세요.');if(r.towerType!==undefined&&(typeof r.towerType!=='string'||r.towerType.length>60))throw Error('철탑 형태를 확인해주세요.');if(r.towerPaintColor!==undefined&&!['친환경','항공도장','은분'].includes(r.towerPaintColor))throw Error('철탑 도장색상을 확인해주세요.');if(r.towerHeight!==undefined&&(!Number.isFinite(r.towerHeight)||r.towerHeight<0.01||r.towerHeight>999))throw Error('철탑 높이를 확인해주세요.');if(r.part==='피뢰기'&&!(r.arresterCircuits===undefined?CHOICES['피뢰기'].includes(r.arresterCircuit):Array.isArray(r.arresterCircuits)&&new Set(r.arresterCircuits).size===r.arresterCircuits.length&&r.arresterCircuits.every(value=>CHOICES['피뢰기'].includes(value))))throw Error('피뢰기 설치 회선을 확인해주세요.');if(r.arcFittings!==undefined&&(!r.arcFittings||typeof r.arcFittings!=='object'||Array.isArray(r.arcFittings)||!Object.entries(r.arcFittings).every(([k,v])=>ARC_FITTING_KEYS.includes(k)&&['yes','no'].includes(v))))throw Error('아킹혼·아킹링 설치 여부를 확인해주세요.');
if(r.protectionTypes!==undefined&&(!r.protectionTypes||typeof r.protectionTypes!=='object'||Array.isArray(r.protectionTypes)||!Object.entries(r.protectionTypes).every(([n,v])=>['1','2'].includes(n)&&['arrester','arc'].includes(v)&&(v==='arrester')===arresterLocations(r).includes('#'+n))))throw Error('회선별 피뢰기·아킹혼·아킹링을 확인해주세요.');
if(r.protectionSides!==undefined&&(!r.protectionSides||typeof r.protectionSides!=='object'||Array.isArray(r.protectionSides)||!Object.entries(r.protectionSides).every(([id,v])=>ARRESTER_SIDES.some(s=>s.id===id)&&['arrester','arc','none','unknown'].includes(v)&&(v==='arrester')===!!r.arresterSides?.includes(id))))throw Error('전원측·부하측 설비를 확인해주세요.');
if(r.arresterPresence!==undefined&&(!r.arresterPresence||typeof r.arresterPresence!=='object'||Array.isArray(r.arresterPresence)||!Object.entries(r.arresterPresence).every(([n,v])=>['1','2'].includes(n)&&['yes','no'].includes(v)&&(v==='yes')===arresterLocations(r).includes('#'+n))))throw Error('피뢰기 설치 여부를 확인해주세요.');
if(r.arresterCounts!==undefined){
  const counts=r.arresterCounts;
  if(!counts||typeof counts!=='object'||Array.isArray(counts)||!Object.entries(counts).every(([id,n])=>ARRESTER_SIDES.some(s=>s.id===id)&&Number.isSafeInteger(n)&&n>=0&&(n>0)===!!r.arresterSides?.includes(id)))throw Error('피뢰기 수량을 확인해주세요.');
}if(r.arresterSides!==undefined){
  const sides=r.arresterSides;
  if(!Array.isArray(sides)||new Set(sides).size!==sides.length||!sides.every(id=>ARRESTER_SIDES.some(s=>s.id===id&&arresterLocations(r).includes(s.circuit))))throw Error('피뢰기 설치 방향을 확인해주세요.');
}if(r.ballCircuits!==undefined&&!validBallCircuits(r.ballCircuits,r.ballCount))throw Error('회선별 항공장애표시구 개수와 색상을 확인해주세요.');if(r.lampSides!==undefined&&(!r.lampSides||!['upper','lower'].every(level=>['','left','right'].includes(r.lampSides[level]))))throw Error('항공장애등 위치를 확인해주세요.');if(r.towerNumberPlate!==undefined&&!['부착','미부착','미확인'].includes(r.towerNumberPlate))throw Error('철탑 번호찰 부착 여부를 확인해주세요.');if(r.nationalPointPlate!==undefined&&!['부착','미부착','미확인'].includes(r.nationalPointPlate))throw Error('국가지점번호찰 부착 여부를 확인해주세요.');if(r.towerCircuitCount!==undefined&&![2,4].includes(r.towerCircuitCount))throw Error('철탑 회선 수를 확인해주세요.');if(r.pairedLines!==undefined&&(r.towerCircuitCount!==4||!r.pairedLines||!['upper','lower'].every(position=>typeof r.pairedLines[position]==='string'&&r.pairedLines[position].length<=80)||(r.pairedLines.upper&&r.pairedLines.upper===r.pairedLines.lower)))throw Error('병가선로 배치를 확인해주세요.');ids.add(r.id);return migrate(r);});return records;}
// Each level has two distinct photo slots, not two arbitrary images.
function insulatorPinStatus(count,hasInfo){
  if(count>=2)return {color:'#008859',label:'전체 등록'};
  if(count>0||hasInfo)return {color:'#f6c744',label:'일부 등록'};
  return {color:'#d63233',label:'미등록'};
}
const api={towerDesignClass,towerDesign,designVoltage,towerProportions,insulatorAssembly,recordedDiscs,visualDiscs,damperSummary,arcGeometry,specialAviationLayout,SPECIAL_LAMP_SLOTS,SPECIAL_LAMP_KEYS,specialLampLabel,specialLampClass,specialAviationLamps,insulatorPinStatus,suspensionDefaults,validSuspension,parseInsulatorYearMonth,validInsulatorKinds,insulatorInfoLabel,conductorLabel,insulatorLayoutLabel,validInsulatorDates,insulatorDateLabel,protectionType,protectionSide,protectionSideLabel,protectionNames,ARC_FITTING_KEYS,arcFittingLabel,arresterPresence,sortedLines,groundCircuit,GROUND_KEYS,groundCounts,stringLabel,validStrings,poleType,tubularPoleProfile,steelPoleProfile,ARRESTER_SIDES,arresterLabel,DAMPER_KEYS,checklistFields,checkedValues,LINES,PARTS,CHOICES,migrate,latest,label,scene,validate,groundLabel,validGround,validNumbers,LAMP_KEYS,lampIntensity,sharedPart,arresterLocations,ballLabel,validBallCircuits};if(typeof module!=='undefined')module.exports=api;else root.LedgerModel=api;
})(globalThis);
