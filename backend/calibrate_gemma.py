# =============================================================================
# gemma4-lab — Script de calibracion visual para Gemma sobre PDF de referencia
# Copyright (c) 2026 David Bueno Vallejo · https://davidbuenov.com
# Licensed under the MIT License. See LICENSE for details.
# =============================================================================

import os
import sys
import json
from pathlib import Path

# Añadir el backend al path
sys.path.append(str(Path(__file__).resolve().parent))

try:
    import fitz  # PyMuPDF
    from PIL import Image
    from providers.local_gemma import analyze_slide_local
except ImportError as e:
    print(f"Error de importación: {e}")
    sys.exit(1)

def calibrate():
    pdf_path = Path(r"d:\Programacion\github-davidbuenov\dbv-pdf2deck\docs_david\pruebas\The_AI_Director.pdf")
    if not pdf_path.exists():
        print(f"ERROR: No se encuentra el PDF en {pdf_path}")
        return

    print(f"--- FASE 1: RENDERIZADO DE PRUEBA ---")
    doc = fitz.open(str(pdf_path))
    page = doc[0]
    
    # Renderizar a 2x escala para mejor detalle (144 dpi)
    pix = page.get_pixmap(matrix=fitz.Matrix(2, 2))
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    
    w, h = img.size
    print(f"Imagen de calibración lista: {w}x{h}")
    img.save("calibration_test.png")

    print(f"\n--- FASE 2: INFERENCIA GEMMA 4 (RUTA A) ---")
    # analyze_slide_local ya imprime los RAW_COORDS si lo configuramos
    result = analyze_slide_local(img)
    
    print("\n--- FASE 3: ANALISIS DE DESPLAZAMIENTO ---")
    print(f"Color de fondo detectado por el modelo: {result.bg_color}")
    
    if not result.elements:
        print("El modelo NO detectó ningún texto. Revisa que el servidor de C++ esté activo.")
        return

    # Mostrar los 3 primeros para calibrar
    for i, el in enumerate(result.elements[:3]):
        print(f"[{i+1}] TEXTO: '{el.get('text')}'")
        print(f"    RECT (CALCULADO): {el.get('rect')}")
        # Estimación manual de donde debería estar el título si es The AI Director
        # Típicamente el título está arriba.

    print("\n--- FASE 4: SUGERENCIA DE CORRECCION ---")
    print("Compara estos resultados con la imagen 'calibration_test.png'.")
    print("Si el texto está arriba pero Y tiene un valor alto, el eje está invertido.")

if __name__ == "__main__":
    calibrate()
