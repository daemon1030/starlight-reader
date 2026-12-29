import type { Box, VisualRegion } from "../../shared/types";
import type { TextFragment } from "./parse";

type Matrix = number[];
const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3],
  a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5],
];
const union = (a: Box, b: Box): Box => [Math.min(a[0],b[0]), Math.min(a[1],b[1]), Math.max(a[2],b[2]), Math.max(a[3],b[3])];
function transformed(box: Box, m: Matrix): Box {
  const points = [[box[0],box[1]], [box[0],box[3]], [box[2],box[1]], [box[2],box[3]]]
    .map(([x,y]) => [m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]]);
  return [Math.min(...points.map(p=>p[0])), Math.min(...points.map(p=>p[1])), Math.max(...points.map(p=>p[0])), Math.max(...points.map(p=>p[1]))];
}
export function graphicalBounds(list: { fnArray: number[]; argsArray: any[] }, ops: Record<string, number>): Box[] {
  const boxes: Box[] = [], stack: Matrix[] = [];
  let matrix = [1,0,0,1,0,0];
  for (let i=0;i<list.fnArray.length;i++) {
    const op = list.fnArray[i], args = list.argsArray[i];
    if (op === ops.save) stack.push([...matrix]);
    else if (op === ops.restore || op === ops.paintFormXObjectEnd) matrix = stack.pop() ?? [1,0,0,1,0,0];
    else if (op === ops.transform) matrix = multiply(matrix, args);
    else if (op === ops.paintFormXObjectBegin) {
      stack.push([...matrix]);
      if (args[0]) matrix = multiply(matrix,args[0]);
    } else if ([ops.paintImageXObject, ops.paintInlineImageXObject, ops.paintImageMaskXObject].includes(op)) boxes.push(transformed([0,0,1,1],matrix));
    else if (op === ops.constructPath && args[2]?.length === 4) {
      const box = transformed(args[2],matrix);
      // Ignore rules, glyphs, and tiny decorative marks.
      if (box[2]-box[0] > 30 && box[3]-box[1] > 20) boxes.push(box);
    } else if (op === ops.paintImageXObjectRepeat) {
      const [,sx,sy,positions] = args;
      for (let j=0;j<positions.length;j+=2) boxes.push(transformed([0,0,1,1],multiply(matrix,[sx,0,0,sy,positions[j],positions[j+1]])));
    }
  }
  return boxes;
}
export function fragmentBox(item: TextFragment): Box {
  const h = Math.max(item.height, Math.hypot(item.transform[2],item.transform[3]),1);
  return [item.transform[4],item.transform[5]-h*.2,item.transform[4]+item.width,item.transform[5]+h*.85];
}
export function insideRegion(item: TextFragment, box: Box, width: number, height: number, origin: number[] = [0,0]) {
  const x = (item.transform[4]+item.width/2-origin[0])/width;
  const y = 1-(item.transform[5]-origin[1])/height;
  return x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
}
export function detectVisualRegions(items: TextFragment[], width: number, height: number, graphics: Box[], origin: number[] = [0,0]): VisualRegion[] {
  const text = items.map(i=>i.str).join(" ");
  const normalize = (b: Box): Box => [Math.max(0,(b[0]-origin[0]-3)/width), Math.max(0,1-(b[3]-origin[1]+3)/height), Math.min(1,(b[2]-origin[0]+3)/width), Math.min(1,1-(b[1]-origin[1]-3)/height)];
  const candidates: { kind: VisualRegion["kind"]; box: Box }[] = [];
  if (text.replace(/\s/g,"").length < 20 && graphics.some(b=>(b[2]-b[0])*(b[3]-b[1]) > width*height*.6)) {
    return [{ id:"scan",kind:"scan",box:[0,0,1,1],text }];
  }
  const rows: { y:number; items:TextFragment[] }[] = [];
  for (const item of items.filter(i=>i.str.trim())) {
    let row = rows.find(r=>Math.abs(r.y-item.transform[5])<3);
    if (!row) { row={y:item.transform[5],items:[]}; rows.push(row); }
    row.items.push(item);
  }
  rows.sort((a,b)=>b.y-a.y);
  const cells = rows.map(row => {
    const groups: TextFragment[][] = [];
    for (const item of [...row.items].sort((a,b)=>a.transform[4]-b.transform[4])) {
      const last=groups.at(-1)?.at(-1);
      if (last && item.transform[4]-(last.transform[4]+last.width)<Math.max(item.height,8)*1.2) groups.at(-1)!.push(item);
      else groups.push([item]);
    }
    return groups.map(group=>({text:group.map(i=>i.str).join(" "),x:group[0].transform[4],items:group}));
  });
  const numeric = (index: number) => cells[index].length >= 2 && cells[index].some(c=>/^\s*[+−-]?\d[\d.,±%()\s*†+-]*\s*$/.test(c.text)) && cells[index].every(c=>c.text.length<100);
  const consumed = new Set<number>();
  for (let i=0;i<rows.length;i++) {
    if (!numeric(i) || consumed.has(i)) continue;
    const group=[i];
    for (let j=i+1;j<rows.length && rows[group.at(-1)!].y-rows[j].y<26;j++) {
      if (!numeric(j) || Math.abs(cells[i][0].x-cells[j][0].x)>12) break;
      const aligned=cells[j].filter(c=>cells[i].some(a=>Math.abs(a.x-c.x)<14)).length;
      if (aligned<2) break;
      group.push(j);
    }
    const above=i-1;
    const header=above>=0 && rows[above].y-rows[i].y<25 && cells[above].length>=2 && cells[above].every(c=>c.text.length<70) && cells[above].filter(c=>cells[i].some(a=>Math.abs(a.x-c.x)<14)).length>=2;
    if (group.length<2 && !(header && /\b(?:model|method|score|accuracy|dataset|precision|recall|metric|value)\b/i.test(cells[above].map(c=>c.text).join(" ")))) continue;
    if (header) group.unshift(above);
    group.forEach(n=>consumed.add(n));
    candidates.push({kind:"table",box:normalize(group.flatMap(n=>rows[n].items).map(fragmentBox).reduce(union))});
  }
  for (let i=0;i<rows.length;i++) {
    const line=rows[i].items.map(f=>f.str).join(" ");
    const proseWords=(line.match(/[A-Za-z]{3,}/g)??[]).filter(word=>!/^(?:sin|cos|tan|log|exp|lim|max|min|arg|sum|prod|frac|sqrt|left|right|mathbb|mathbf|mathrm)$/i.test(word));
    if (!consumed.has(i) && /[=∑∫]/.test(line) && proseWords.length<=1 && line.length<160) {
      candidates.push({kind:"equation",box:normalize(rows[i].items.map(fragmentBox).reduce(union))});
    }
  }
  for (const graphic of graphics) {
    const area=(graphic[2]-graphic[0])*(graphic[3]-graphic[1])/(width*height);
    if (area<.003 || area>.98 || (area>.65 && text.length>300) || graphic[2]-graphic[0]<25 || graphic[3]-graphic[1]<20) continue;
    candidates.push({kind:"figure",box:normalize(graphic)});
  }
  // Some vector charts expose text labels but no single graphic bounding box.
  // Use a nearby caption and sparse rows in the same column to locate those labels.
  const caption = /^(?:fig(?:ure)?\.?|table)\s+[A-Z]?\d+[a-z]?(?:\s*[.:|–—-]|\s*$)/i;
  const cellBox = (cell: typeof cells[number][number]) => cell.items.map(fragmentBox).reduce(union);
  const sparse = (cell: typeof cells[number][number]) =>
    (cell.text.match(/\p{L}{2,}/gu)?.length ?? 0) < 5 &&
    cellBox(cell)[2]-cellBox(cell)[0] < width*.28;
  const middle = origin[0]+width/2;
  const twoColumns = cells.flat().filter(c=>!sparse(c)&&cellBox(c)[2]<=middle+2).length>=2 &&
    cells.flat().filter(c=>!sparse(c)&&c.x>=middle-2).length>=2;
  for (let i=0;i<rows.length;i++) {
    for (const label of cells[i].filter(c=>caption.test(c.text))) {
      const table=/^table/i.test(label.text), box=cellBox(label);
      const size=Math.max(...label.items.map(f=>f.height),8);
      const minX=twoColumns&&label.x>=middle-2?middle-2:origin[0];
      const maxX=twoColumns&&box[2]<=middle+2?middle+2:origin[0]+width;
      for (const step of table?[-1,1]:[-1]) {
        const found: typeof cells[number] = [];
        let lastY=rows[i].y;
        for(let j=i+step;j>=0&&j<rows.length;j+=step) {
          const local=cells[j].filter(c=>c.x>=minX&&cellBox(c)[2]<=maxX);
          if(!local.length) continue;
          if(Math.abs(rows[j].y-lastY)>size*6 || Math.abs(rows[j].y-rows[i].y)>width*.55) break;
          if(local.some(c=>caption.test(c.text)||!sparse(c)||c.items.some(f=>f.height>size*1.25))) break;
          found.push(...local);
          lastY=rows[j].y;
        }
        if(found.length>=2&&(table||found.some(c=>/^\s*[+−-]?\d[\d.,%±+−–— ]*\s*$/.test(c.text))||new Set(found.map(c=>Math.round(c.x/10))).size>1)) {
          candidates.push({kind:table?"table":"figure",box:normalize(found.map(cellBox).reduce(union))});
        }
      }
    }
  }
  // Join overlapping graphic pieces and nested table rules, without swallowing adjacent prose.
  const merged: typeof candidates = [];
  for (const candidate of candidates) {
    const hit=merged.find(r=>Math.min(r.box[2],candidate.box[2])-Math.max(r.box[0],candidate.box[0])>0 && Math.min(r.box[3],candidate.box[3])-Math.max(r.box[1],candidate.box[1])>0);
    if (hit) { hit.box=union(hit.box,candidate.box); if(candidate.kind==="table") hit.kind="table"; }
    else merged.push(candidate);
  }
  return merged.filter(r=>r.box[0]<r.box[2] && r.box[1]<r.box[3]).sort((a,b)=>a.box[1]-b.box[1] || a.box[0]-b.box[0]).map((r,i)=>({
    ...r,id:`visual-${i}`,text:items.filter(item=>insideRegion(item,r.box,width,height,origin)).map(item=>item.str).join(" "),
  }));
}
