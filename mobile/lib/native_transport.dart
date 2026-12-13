import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';

/// A USB build has a private trust store for just its loopback connection.
/// Do not accept invalid certificates or change trust for Supabase traffic.
http.Client workflowTransport(String origin) {
  const pin = String.fromEnvironment('SPROUTSYNC_USB_CERT');
  if (origin != 'https://127.0.0.1:8443' || pin.isEmpty) return http.Client();
  final tls = SecurityContext(withTrustedRoots: false)
    ..setTrustedCertificatesBytes(base64Decode(pin));
  final client = HttpClient(context: tls)..findProxy = (_) => 'DIRECT';
  return IOClient(client);
}
