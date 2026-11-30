# Local Hardware Agent (Opsional — Port 8001)

Agent ini **bersifat opsional** dan hanya perlu dijalankan di PC/Laptop/STB booth apabila kondisi lapangan membutuhkan:
- Kamera DSLR via **USB (`gphoto2`)**
- Kamera Mirrorless **Sony Alpha Wi-Fi Direct (`192.168.122.1`)**
- Printer fisik via **CUPS Spooler**

Jika booth menggunakan **Webcam / HDMI-to-USB Capture Card** dan **Direct Silent Web Printing**, agent ini **tidak perlu dijalankan** (aplikasi berjalan 100% serverless dari Vercel + Supabase).

## Cara Menjalankan
Dari root repositori:
```bash
uvicorn hardware-agent.app:app --host 0.0.0.0 --port 8001
```
Atur driver kamera sesuai lapangan di `.env` atau langsung dari `/admin`:
```env
CAMERA_DRIVER=wifi
CAMERA_WIFI_IP=192.168.122.1
PRINTER_DRIVER=cups
```
