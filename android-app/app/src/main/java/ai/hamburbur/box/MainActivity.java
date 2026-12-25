package ai.hamburbur.box;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.net.URI;

public final class MainActivity extends Activity {
    private static final String PREFS = "hamburburbox";
    private static final String DEFAULT_URL = "https://hamburburbox.taile72e9a.ts.net";
    private EditText address;
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String saved = prefs.getString("server", DEFAULT_URL);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(16, 23, 19));

        TextView title = new TextView(this);
        title.setText("HamburburBox");
        title.setTextColor(Color.rgb(194, 242, 143));
        title.setTextSize(22);
        title.setGravity(Gravity.CENTER_VERTICAL);
        title.setPadding(dp(16), dp(12), dp(16), dp(8));
        root.addView(title, new LinearLayout.LayoutParams(-1, -2));

        LinearLayout connect = new LinearLayout(this);
        connect.setPadding(dp(12), dp(4), dp(12), dp(10));
        connect.setGravity(Gravity.CENTER_VERTICAL);
        address = new EditText(this);
        address.setSingleLine(true);
        address.setTextColor(Color.WHITE);
        address.setHintTextColor(Color.LTGRAY);
        address.setHint("https://your-hamburburbox-server");
        address.setText(saved);
        address.setTextSize(13);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setImeOptions(EditorInfo.IME_ACTION_GO);
        connect.addView(address, new LinearLayout.LayoutParams(0, dp(48), 1));
        Button go = new Button(this);
        go.setText("Connect");
        connect.addView(go, new LinearLayout.LayoutParams(-2, dp(48)));
        root.addView(connect, new LinearLayout.LayoutParams(-1, -2));

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !"http".equalsIgnoreCase(request.getUrl().getScheme())
                        && !"https".equalsIgnoreCase(request.getUrl().getScheme());
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);

        go.setOnClickListener(v -> connect());
        address.setOnEditorActionListener((v, action, event) -> {
            if (action == EditorInfo.IME_ACTION_GO || action == EditorInfo.IME_ACTION_DONE) {
                connect();
                return true;
            }
            return false;
        });
        if (state == null) {
            if (!saved.isEmpty()) web.loadUrl(saved);
            else showConnectHint();
        } else {
            web.restoreState(state);
            if (web.getUrl() == null) {
                if (!saved.isEmpty()) web.loadUrl(saved);
                else showConnectHint();
            }
        }
    }

    private void showConnectHint() {
        String page = "<!doctype html><html><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<body style='margin:0;background:#101713;color:#eaf4eb;font:16px sans-serif;display:grid;place-items:center;height:100vh;text-align:center'>"
                + "<div><h2 style='color:#c2f28f'>Connect to HamburburBox</h2>"
                + "<p>Enter your server URL above, then press Connect.</p>"
                + "<p style='color:#91a397'>Example: http://192.168.1.20:8765</p></div></body></html>";
        web.loadDataWithBaseURL("https://hamburburbox.invalid/", page, "text/html", "UTF-8", null);
    }

    private void connect() {
        String value = address.getText().toString().trim();
        try {
            URI uri = URI.create(value);
            if (!("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme())) || uri.getHost() == null) {
                throw new IllegalArgumentException();
            }
            value = uri.toString().replaceAll("/+$", "");
            address.setText(value);
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("server", value).apply();
            web.loadUrl(value);
        } catch (Exception error) {
            Toast.makeText(this, "Enter a valid http:// or https:// server URL", Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.stopLoading();
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
