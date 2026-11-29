# Unir los Excel de los dispositivos (fin de día)

Cada iPad/iPhone sube su propio Excel a OneDrive (`European Rotors 2026/Macori-leads-European-Rotors-2026-<dispositivo>.xlsx`).
`merge_leads.py` los junta en **`Macori-leads-European-Rotors-2026-MERGED.xlsx`** (misma carpeta): hojas All leads / Hot / Interested / Curious,
columna `Device`, sin duplicados, ordenado por fecha. No toca los archivos originales y se puede ejecutar las veces que haga falta.

## Requisitos (en un ordenador con la carpeta de OneDrive sincronizada)
```
pip install openpyxl
```

## Uso manual
```
python merge_leads.py                       # busca solo OneDrive\European Rotors 2026
python merge_leads.py "RUTA\European Rotors 2026"
python merge_leads.py --day 2026-12-02      # además crea la hoja "Day 2026-12-02"
```

## Automático cada día (p. ej. 19:00)
**Windows** (Programador de tareas, PowerShell):
```
schtasks /Create /SC DAILY /ST 19:00 /TN "Macori merge leads" /TR "python C:\ruta\merge_leads.py"
```
**macOS/Linux** (`crontab -e`):
```
0 19 * * * /usr/bin/python3 /ruta/merge_leads.py
```
El ordenador debe estar encendido y con OneDrive sincronizado a esa hora; antes de ejecutarlo conviene que los dispositivos hayan guardado (Ajustes → Save now).
