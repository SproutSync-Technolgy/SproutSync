import 'dart:async';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

/// Extract a label without following untrusted URLs.
String labelIdentity(String value) {
  final trimmed = value.trim();
  final uri = Uri.tryParse(trimmed);
  if (uri != null && uri.hasScheme) {
    if (uri.scheme != 'sproutsync' || !['batch', 'device'].contains(uri.host)) {
      return '';
    }
    return uri.pathSegments.join('/').trim();
  }
  return trimmed;
}

/// Reads a chamber or batch label with a keyboard fallback.
class DeviceScanner extends StatefulWidget {
  /// Creates the DeviceScanner widget or field definition.
  const DeviceScanner({
    super.key,
    this.title = 'Scan device QR',
    this.helper = 'Scan the QR code or enter the serial number manually.',
    this.manualLabel = 'Or enter serial number',
  });

  /// Page title and short instruction shown before the camera.
  final String title, helper, manualLabel;
  @override
  State<DeviceScanner> createState() => _DeviceScannerState();
}

class _DeviceScannerState extends State<DeviceScanner> {
  bool scanned = false;
  final manual = TextEditingController();
  final controller = MobileScannerController();
  @override
  void dispose() {
    manual.dispose();
    controller.dispose();
    super.dispose();
  }

  void complete(String value) {
    if (scanned || value.trim().isEmpty) return;
    scanned = true;
    unawaited(controller.stop());
    Navigator.pop(context, value.trim());
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.title)),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(widget.helper, style: Theme.of(context).textTheme.bodyLarge),
          const SizedBox(height: 18),
          SizedBox(
            height: 300,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: MobileScanner(
                controller: controller,
                onDetect: (capture) {
                  for (final barcode in capture.barcodes) {
                    if (barcode.rawValue != null) {
                      complete(barcode.rawValue!);
                      break;
                    }
                  }
                },
                errorBuilder: (context, error) => const Center(
                  child: Text('Camera unavailable. Enter the label below.'),
                ),
              ),
            ),
          ),
          const SizedBox(height: 24),
          TextField(
            controller: manual,
            decoration: InputDecoration(labelText: widget.manualLabel),
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: () => complete(manual.text),
            child: const Text('Continue'),
          ),
        ],
      ),
    ),
  );
}
