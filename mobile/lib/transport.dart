import 'package:http/http.dart' as http;

/// Browser builds use the operating system trust store.
http.Client workflowTransport(String origin) => http.Client();
