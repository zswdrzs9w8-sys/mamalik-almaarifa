const numberWords=new Map([
 ['صفر',0],['واحد',1],['واحده',1],['احد',1],['الاول',1],['الاولي',1],
 ['اثنان',2],['اثنين',2],['اثنتان',2],['اثنتين',2],['الثاني',2],['الثانيه',2],
 ['ثلاث',3],['ثلاثه',3],['الثالث',3],['الثالثه',3],['اربع',4],['اربعه',4],['الرابع',4],['الرابعه',4],
 ['خمس',5],['خمسه',5],['الخامس',5],['الخامسه',5],['ست',6],['سته',6],['السادس',6],['السادسه',6],
 ['سبع',7],['سبعه',7],['السابع',7],['السابعه',7],['ثمانيه',8],['الثامن',8],['الثامنه',8],
 ['تسع',9],['تسعه',9],['التاسع',9],['التاسعه',9],['عشر',10],['عشره',10],['العاشر',10],['العاشره',10],
 ['احد عشر',11],['اثنا عشر',12],['عشرون',20],['ثلاثون',30],['اربعون',40],
 ['خمسون',50],['ستون',60],['سبعون',70],['ثمانون',80],['تسعون',90],['تسعين',90],['مئه',100],['مائه',100]
]);
const fillers=new Set(['عام','العام','سنه','السنه','الهجريه','للهجره','عدد']);
const ambiguous=new Set(['عمرو','عمر','علي','العلي']);

export function normalize(text){
 return String(text??'').normalize('NFKC').toLowerCase()
  .replace(/[\u064b-\u065f\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
  .replace(/[٠-٩]/g,digit=>'٠١٢٣٤٥٦٧٨٩'.indexOf(digit)).replace(/[۰-۹]/g,digit=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))
  .replace(/صلي? الله عليه وسلم|رضي الله عنهم(?:ا)?|رضي الله عنه[ا]?|عليه السلام|عليها السلام/g,' ')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

function quantities(text){
 const words=text.split(/\s+/).filter(word=>!fillers.has(word));
 if(!/^\d+$/.test(words[0]||'')&&!numberWords.has(words[0]))return {numbers:[],units:text};
 const numbers=[], units=[];
 for(let i=0;i<words.length;i++){
  const pair=numberWords.get(words[i]+' '+words[i+1]);
  if(pair!==undefined){numbers.push(pair);i++;continue}
  const number=/^\d+$/.test(words[i])?Number(words[i]):numberWords.get(words[i]);
  if(number!==undefined)numbers.push(number);
  else if(!fillers.has(words[i]))units.push(words[i]);
 }
 return {numbers,units:units.join(' ')};
}

function distance(a,b){
 let previous=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const row=[i];
  for(let j=1;j<=b.length;j++)row[j]=Math.min(previous[j]+1,row[j-1]+1,previous[j-1]+Number(a[i-1]!==b[j-1]));
  previous=row;
 }
 return previous[b.length];
}

function textEqual(a,b){
 const noArticle=value=>value.startsWith('ال')&&value.length>3?value.slice(2):value;
 return a.replaceAll(' ','')===b.replaceAll(' ','') || noArticle(a)===noArticle(b);
}

export function correctAnswer(submission,answer,aliases=[]){
 const given=normalize(submission),expected=normalize(answer);
 if(!given||!expected)return false;
 if(textEqual(given,expected)||aliases.some(alias=>textEqual(given,normalize(alias))))return true;
 const numberA=quantities(given),numberB=quantities(expected);
 if(numberA.numbers.length||numberB.numbers.length){
  return numberA.numbers.length===numberB.numbers.length&&numberA.numbers.every((n,i)=>n===numberB.numbers[i])&&
   (!numberA.units||!numberB.units||textEqual(numberA.units,numberB.units));
 }
 const shortName=expected.match(/^(\S+)\s+(?:بن|ابن|بنت)\s+/)?.[1];
 if(shortName===given)return true;
 const shortDefinition=expected.replace(/^(?:سوره|مسجد|غار|الامام|جبل|نهر|مدينه)\s+/,'');
 if(textEqual(given,shortDefinition))return true;
 const a=given.replaceAll(' ',''),b=expected.replaceAll(' ','');
 if(ambiguous.has(a)&&ambiguous.has(b))return false;
 const length=Math.max(a.length,b.length),limit=length>=12?2:length>=5?1:0;
 return Math.abs(a.length-b.length)<=limit&&distance(a,b)<=limit;
}
