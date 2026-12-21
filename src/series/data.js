// An optional heading, followed by x,y or x,y,dy or x,y,dx,dy.
// Only finite decimal fields are accepted. No formulas or HTML.
export function readPoints(text) {
  const rows = text.trim().split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
  const fields = line => line.split(/[,;\t]/).map(s => s.trim());
  const number = s => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) && Number.isFinite(+s);
  if (rows.length && fields(rows[0]).every(s => /[a-z]/i.test(s) && !number(s))) rows.shift();
  if (!rows.length) throw new Error('No data rows found');
  const count = fields(rows[0]).length;
  const data = { x: [], y: [], dx: [], dy: [] };
  rows.forEach((line,i) => {
    const row = fields(line);
    if (count < 2 || count > 4 || row.length !== count || !row.every(number) || row.slice(2).some(s => +s < 0))
      throw new Error('Invalid data at row ' + (i + 1) + '. Use x,y with optional nonnegative uncertainties.');
    data.x.push(+row[0]);
    data.y.push(+row[1]);
    data.dx.push(count === 4 ? +row[2] : 0);
    data.dy.push(count >= 3 ? +row.at(-1) : 0);
  });
  return data;
}

export function validPoints(data) {
  return data?.x?.length > 0 && ['x','y','dx','dy'].every(key => Array.isArray(data[key]) &&
    data[key].length === data.x.length && data[key].every(v => Number.isFinite(v) && (key.length === 1 || v >= 0)));
}
