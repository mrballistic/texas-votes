import subprocess
import tempfile
from pathlib import Path

import geopandas as gpd

from txvotes.errors import StageError


def write_tiles(gdf: gpd.GeoDataFrame, target: Path, minzoom: int, maxzoom: int) -> None:
    """Write a PMTiles file whose single layer is named after the file."""
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "input.fgb"
        gdf.to_crs(4326).to_file(source, driver="FlatGeobuf")
        command = [
            "tippecanoe",
            "--quiet",
            "--force",
            f"--output={target}",
            f"--layer={target.stem}",
            f"--minimum-zoom={minzoom}",
            f"--maximum-zoom={maxzoom}",
            "--no-tile-size-limit",
            "--no-feature-limit",
            # Every unit must survive at every zoom: the map colors units by ID.
            "--no-tiny-polygon-reduction",
            "--detect-shared-borders",
            str(source),
        ]
        try:
            subprocess.run(command, check=True, capture_output=True, text=True)
        except FileNotFoundError as error:
            raise StageError(5, "tippecanoe is not installed (brew install tippecanoe)") from error
        except subprocess.CalledProcessError as error:
            raise StageError(5, f"tippecanoe failed for {target.name}: {error.stderr}") from error
