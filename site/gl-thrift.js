// =============================================================================
// BỚT LỆNH GỬI THỪA CHO GPU
// three.js gửi lại các mảng thông số (đèn, ma trận bóng, số nhà đang chìm) mỗi lần đổi vật liệu, dù giá trị y nguyên.
// Mỗi chương trình shader tự giữ giá trị cũ, nên trùng thì khỏi gửi. Trên điện thoại mỗi lệnh thừa đều tốn thời gian.
// =============================================================================
export function thriftyUniforms(gl) {
  const last = new WeakMap();                    // vị trí thông số → bản sao lần gửi gần nhất
  function fresh(at, data) {
    const had = last.get(at), n = data.length;
    if (!had || had.length !== n) { last.set(at, Float32Array.from(data)); return true; }
    for (let i = 0; i < n; i++) if (had[i] !== data[i]) { for (; i < n; i++) had[i] = data[i]; return true; }
    return false;
  }
  for (const name of ['uniform2fv', 'uniform3fv', 'uniform4fv']) {
    const send = gl[name];
    gl[name] = function (at, data, ...cut) { if (!at || cut.length || fresh(at, data)) send.call(gl, at, data, ...cut); };
  }
  for (const name of ['uniformMatrix3fv', 'uniformMatrix4fv']) {
    const send = gl[name];
    gl[name] = function (at, flip, data, ...cut) { if (!at || flip || cut.length || fresh(at, data)) send.call(gl, at, flip, data, ...cut); };
  }
}
