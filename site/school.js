export const firstSchoolYear=1965;
export const entrySpawn=Object.freeze({x:0,y:0,z:43,map:'f0_gate'});

export function cohortCode(year){
  return Number.isInteger(year)&&year>=firstSchoolYear?'K'+(year-firstSchoolYear+1):'';
}

// Năm học bắt đầu từ tháng 8: tháng 12/2026 thuộc năm học 2026 - 2027
export function schoolYear(day=new Date(),dash=' - '){
  const first=day.getFullYear()-(day.getMonth()<7?1:0);
  return first+dash+(first+1);
}
