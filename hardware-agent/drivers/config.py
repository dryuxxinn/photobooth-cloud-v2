import os


class HardwareSettings:
    CAMERA_DRIVER: str = os.getenv("CAMERA_DRIVER", "simulation")
    CAMERA_MODEL: str = os.getenv("CAMERA_MODEL", "Sony Alpha a6400 (Wi-Fi)")
    CAMERA_WIFI_IP: str = os.getenv("CAMERA_WIFI_IP", "192.168.122.1")
    CAMERA_WIFI_PORT: int = int(os.getenv("CAMERA_WIFI_PORT", "10000"))
    CAMERA_WIFI_PROTOCOL: str = os.getenv("CAMERA_WIFI_PROTOCOL", "sony_http")
    PRINTER_DRIVER: str = os.getenv("PRINTER_DRIVER", "simulation")
    PRINTER_NAME: str = os.getenv("PRINTER_NAME", "Photo_Printer_Default")


settings = HardwareSettings()
