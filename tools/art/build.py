"""Dựng lại mọi thứ game tự làm trong site/assets: mô hình, lớp phủ, khói lửa, biểu tượng.

  pip install numpy scipy numba pillow
  python tools/art/build.py                    xem danh sách phần
  python tools/art/build.py shirt icons        dựng vài phần
  python tools/art/build.py -j 6 all           dựng hết, sáu phần chạy cùng lúc

Cần Blender 4.5 (mô hình) và Chrome (biểu tượng, rặng cây). Không tự tìm thấy thì đặt BLENDER, CHROME.
ART_OUT=<thư mục> để dựng thử mà không đè lên game.
Tệp trung gian nằm trong tools/work/art, có cả .blend của từng bộ đồ để mở sửa tay.
Dựng xong không phải đổi số phiên bản: máy chủ tự gắn mã theo nội dung tệp.

Lớp phủ tường, gạch, đồng ruộng: tools/build_world_textures.py, tools/build_country_textures.py. Chữ: tools/build_font.py.
"""
import glob
import os
import shutil
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__)).replace('\\', '/')
WORK = os.path.abspath(HERE + '/../work/art')
NOISE = ('Fra:', 'Saved:', 'Time:', 'Blender ', 'Baking map', 'Info:')
say = threading.Lock()


def outfit(name, steps=0, size=1024):
    """Đồ vải: khối kín -> thả rủ lên người -> lưới game + nướng chi tiết -> tô màu. Đồ cứng bỏ qua bước thả rủ."""
    m, a, b, c = 'st_' + name, *(f'{name}_{i}.npz' for i in range(3))
    cloth = [('blender', 'student/mesh.py', m, .0055, a), ('python', 'student/drape.py', m, a, b, steps)] if steps else []
    return cloth + [('blender', 'student/finish.py', m, b, c, size), ('python', 'student/paint.py', m, c, 'out', name), ('python', 'student/packfit.py', name)]


def picture(job):
    return [('node', 'pictures/capture.mjs', job, 'raw_' + job), ('python', 'pictures/post.py', job, 'raw_' + job)]


PARTS = {
    'statue': ('tượng Nguyễn Trãi + lư hương', [
        ('blender', 'statue/robe_mesh.py', 'robe_0.npz', .012), ('python', 'statue/robe_drape.py', 'robe_0.npz', 'robe_1.npz', 280),
        ('blender', 'statue/assemble.py', 'robe_1.npz', 'statue_low.npz', .004), ('blender', 'statue/assemble.py', 'robe_1.npz', 'statue_high.npz', .0027),
        ('blender', 'statue/statue_bake.py', 'statue_low.npz', 'statue_high.npz', 'statue', 25000, 12000, 2048), ('python', 'statue/statue_tex.py')]),
    'hand': ('bàn tay góc nhìn thứ nhất', [('blender', 'hand/fin.py', 'hand.npz', 1024, 8000), ('python', 'hand/packhand.py')]),
    'sleeves': ('tay áo góc nhìn thứ nhất', [('python', 'hand/sleeve.py', k, 320) for k in ('shirt', 'knit', 'slim')] + [('python', 'hand/sfin.py', 'shirt,knit,slim')]),
    'skin': ('đầu, tay, da học sinh', [('blender', 'student/skin_fin.py', 'skin.npz'), ('python', 'student/packskin.py')]),
    'hair': ('sáu kiểu tóc', [('python', 'student/hair.py')]),
    'shirt': ('sơ mi trắng, quần, giày', outfit('shirt', 220)),
    'jacket': ('áo khoác đồng phục', outfit('jacket', 220)),
    'sport': ('đồ thể dục', outfit('sport', 220)),
    'hoodie': ('áo hoodie', outfit('hoodie', 220)),
    'vest': ('gi-lê len', outfit('vest', 220)),
    'aodai': ('áo dài', outfit('aodai', 260)),
    **{k: (note, outfit(k, size=size)) for k, note, size in (
        ('glasses', 'kính', 64), ('cap', 'mũ lưỡi trai', 1024), ('phones', 'tai nghe', 512), ('pack', 'ba lô', 1024), ('scarf', 'khăn', 1024),
        ('non', 'nón lá', 1024), ('kepi', 'mũ bảo vệ', 1024), ('toque', 'mũ bếp', 1024), ('apron', 'tạp dề căng tin', 1024))},
    'cars': ('ô tô ngoài phố', [('blender', 'vehicles/carmesh.py', 'cars.npz'), ('python', 'vehicles/cartex.py')]),
    'bikes': ('xe máy', [('blender', 'vehicles/bikes.py', 'bikes.npz'), ('python', 'vehicles/bikeglb.py')]),
    'boom': ('vụ nổ, cụm khói', [('python', 'fx/boom.py', 'boom.npy', 160, 5, 'boom', 1.75)] + [('python', 'fx/boom.py', f'puff_{k}.npy', 96, k, 'puff') for k in (21, 34)] + [('python', 'fx/pack.py')]),
    'decals': ('vết đạn, vết cháy', [('python', 'fx/decals.py')]),
    'icons': ('biểu tượng vật phẩm, biểu cảm, huy hiệu', picture('items') + picture('emotes') + picture('badges')),
    'trees': ('rặng cây chân trời', picture('trees')),
    'picks': ('ảnh tám ô chọn nhân vật', picture('picks')),
}
AFTER = {'shirt': ('jacket', 'sport', 'hoodie', 'vest')}   # mặc lại quần (và áo) đã rủ của bộ sơ mi


def program(kind):
    if kind == 'python':
        return [sys.executable, '-W', 'ignore']
    if kind == 'node':
        return [os.environ.get('NODE') or 'node']
    exe = os.environ.get('BLENDER') or shutil.which('blender') or next(iter(sorted(glob.glob('C:/Program Files/Blender Foundation/Blender 4.5*/blender.exe'))), None)
    if not exe:
        sys.exit('Không thấy Blender, đặt BLENDER=<đường dẫn blender.exe>')
    return [exe, '-b', '--factory-startup', '--python-exit-code', '1', '-P']


def run(part):
    start = time.time()
    for kind, script, *args in PARTS[part][1]:
        cmd = program(kind) + [f'{HERE}/{script}'] + (['--'] if kind == 'blender' else []) + [str(a) for a in args]
        p = subprocess.Popen(cmd, cwd=WORK, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf8', errors='replace', env={**os.environ, 'PYTHONIOENCODING': 'utf8'})
        tail = []
        for line in p.stdout:
            line = line.rstrip()
            if line and not line.startswith(NOISE):
                tail = tail[-30:] + [line]
        if p.wait():
            with say:
                print('\n'.join(tail))
            raise RuntimeError(f'{part}: {script} hỏng')
        with say:
            print(f'[{part}] {script}: {tail[-1] if tail else "xong"}', flush=True)
    with say:
        print(f'== {part} xong, {time.time() - start:.0f} giây', flush=True)


def main():
    args, jobs = sys.argv[1:], 1
    if '-j' in args:
        i = args.index('-j')
        jobs = int(args[i + 1])
        del args[i:i + 2]
    names = list(PARTS) if args == ['all'] else args
    if not names or set(names) - set(PARTS):
        print(__doc__)
        for k, (note, _) in PARTS.items():
            print(f'  {k:9} {note}')
        return
    os.makedirs(WORK + '/out', exist_ok=True)
    first = [k for k in AFTER if k in names or (set(AFTER[k]) & set(names) and not os.path.exists(f'{WORK}/{k}_1.npz'))]
    for k in first:
        run(k)
    with ThreadPoolExecutor(jobs) as pool:
        for r in [pool.submit(run, k) for k in names if k not in first]:
            r.result()


if __name__ == '__main__':
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf8')
    main()
