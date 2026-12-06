"""Convert the verified Intel FP32 IR to an age-only ONNX graph."""

import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import onnx


ROOT = Path(__file__).resolve().parents[1]
NAME = "age-gender-recognition-retail-0013"
SOURCE = ROOT / ".model-source"
MODELS = ROOT / "public" / "models"


def main():
    xml = SOURCE / f"{NAME}.xml"
    if not xml.is_file() or not xml.with_suffix(".bin").is_file():
        sys.exit("请先运行 npm run models -- --age-source")

    with TemporaryDirectory(dir=SOURCE) as temp:
        converted = Path(temp) / "converted.onnx"
        extracted = Path(temp) / "age.onnx"
        subprocess.run(
            [sys.executable, "-m", "openvino2onnx", str(xml), str(converted), "-n", "-v", "19"],
            check=True,
        )
        onnx.utils.extract_model(str(converted), str(extracted), ["data"], ["fc3_a"])
        model = onnx.load(extracted)
        onnx.helper.set_model_props(model, {
            "upstream": "Intel Open Model Zoo 2023.0 age-gender-recognition-retail-0013 FP32",
            "license": "Apache-2.0",
            "modifications": "Converted from OpenVINO IR to ONNX opset 19; gender output and its unused branch removed.",
        })
        onnx.checker.check_model(model, full_check=True)
        onnx.save(model, extracted)
        extracted.replace(MODELS / f"{NAME}.onnx")

    (MODELS / "NOTICE-age-model.txt").write_text(
        "Based on Intel Open Model Zoo 2023.0 age-gender-recognition-retail-0013 FP32.\n"
        "Licensed under Apache-2.0 (see LICENSE-OpenModelZoo.txt).\n"
        "Converted to ONNX opset 19 and trimmed to the fc3_a age output.\n",
        encoding="utf-8",
    )
    print(MODELS / f"{NAME}.onnx")


if __name__ == "__main__":
    main()
