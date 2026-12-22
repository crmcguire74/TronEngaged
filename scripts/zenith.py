"""Bake the shared zenith radiance map. Run from repo root with NumPy, SciPy and Pillow."""
from pathlib import Path
import numpy as np
from scipy.ndimage import zoom, map_coordinates, gaussian_filter
from PIL import Image

rng = np.random.default_rng(147)
N = 1536
y, x = np.mgrid[-1:1:complex(N), -1:1:complex(N)].astype('f')

def noise(size):
    grid = rng.standard_normal((size, size), dtype='f')
    return zoom(grid, N / size, order=3)

# Two warped layers of turbulent gas crossing a dark dust lane.
def cloud(u, v, decay):
    field = np.zeros_like(x)
    for i in range(9):
        size = 5 * 2**i
        grid = rng.standard_normal((size, size), dtype='f')
        field += decay**i * map_coordinates(grid, [v*size, u*size], order=1, mode='grid-wrap')
    return field

warp = .044*noise(6) + .014*noise(14) + .004*noise(42)
lane = y - .34*x + .3*x*x + warp
gas = cloud(x*.48+warp, lane*.86, .67)
dust = cloud(x*.56, lane+gas*.016, .63)
veil = np.exp(-((lane+.1)*3.8)**2)
density = np.exp(.63*gas-.47*dust) * (.068 + .52*veil)
density *= 1-.87*np.exp(-((lane+.025+.018*dust)*14)**2)
# Faint starlight, bright cores and soft haloes. Mipmaps filter these in stereo.
stars = np.zeros_like(x)
for count, width, intensity in [(4500,.54,.57),(500,.78,1.45),(74,1.08,4)]:
    points = np.zeros_like(x)
    points[rng.integers(N,size=count),rng.integers(N,size=count)] = intensity*rng.uniform(.15,1,count)
    stars += gaussian_filter(points,width) + 2*gaussian_filter(points,4*width)

radiance = .007+.22*density
rgb = np.stack([radiance*.57, radiance*.85, radiance*1.25],axis=-1)
rgb += stars[...,None]
srgb = np.clip(rgb,0,1)**(1/2.2)
out = Path('public/game-assets/panoramas/city/zenith.webp')
Image.fromarray(np.round(srgb*255).astype('uint8')).save(out,quality=92)
