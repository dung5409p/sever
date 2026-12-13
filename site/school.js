export const firstSchoolYear=1965;
export const entrySpawn=Object.freeze({x:0,y:0,z:43,map:'f0_gate'});

export function cohortCode(year){
  return Number.isInteger(year)&&year>=firstSchoolYear?'K'+(year-firstSchoolYear+1):'';
}
