#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::Write;
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::time::Duration;
use base64::Engine;

#[tauri::command]
fn list_serial_ports() -> Result<Vec<String>, String> {
  let ports = serialport::available_ports().map_err(|e| e.to_string())?;
  Ok(ports.into_iter().map(|p| p.port_name).collect())
}

fn decode_base64(data_base64: &str) -> Result<Vec<u8>, String> {
  base64::engine::general_purpose::STANDARD
    .decode(data_base64)
    .map_err(|e| format!("Invalid base64: {e}"))
}

#[tauri::command]
fn print_escpos_serial(port: String, baud_rate: u32, data_base64: String) -> Result<(), String> {
  let data = decode_base64(&data_base64)?;

  let mut p = serialport::new(port, baud_rate)
    .timeout(Duration::from_secs(2))
    .open()
    .map_err(|e| format!("Open serial failed: {e}"))?;

  p.write_all(&data)
    .map_err(|e| format!("Write serial failed: {e}"))?;
  p.flush().ok();
  Ok(())
}

fn resolve_addr(host: &str, port: u16) -> Result<SocketAddr, String> {
  let addrs = (host, port)
    .to_socket_addrs()
    .map_err(|e| format!("Resolve host failed: {e}"))?;
  addrs
    .into_iter()
    .next()
    .ok_or_else(|| "Resolve host returned no addresses".to_string())
}

#[tauri::command]
fn print_escpos_network(host: String, port: u16, data_base64: String) -> Result<(), String> {
  let data = decode_base64(&data_base64)?;
  let addr = resolve_addr(&host, port)?;

  let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(3))
    .map_err(|e| format!("Connect failed: {e}"))?;
  stream
    .set_write_timeout(Some(Duration::from_secs(3)))
    .ok();

  stream
    .write_all(&data)
    .map_err(|e| format!("Write TCP failed: {e}"))?;
  stream.flush().ok();
  Ok(())
}

fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      list_serial_ports,
      print_escpos_serial,
      print_escpos_network
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}


