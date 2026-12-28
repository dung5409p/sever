"""Chỗ ghi kết quả và phông chữ. Đặt ART_OUT để dựng thử ra thư mục khác thay vì đè lên game."""
import os
_here = os.path.dirname(os.path.abspath(__file__)).replace('\\', '/')
SITE = (os.environ.get('ART_OUT') or _here + '/../../site/assets').replace('\\', '/').rstrip('/') + '/'
FONTS = _here + '/fonts/'
PAGE = (os.environ['ART_OUT'].replace('\\', '/').rstrip('/') if os.environ.get('ART_OUT') else _here + '/../../site') + '/'      # ảnh nằm ngay gốc trang
for _d in ('models', 'textures', 'icons'): os.makedirs(SITE + _d, exist_ok=True)
