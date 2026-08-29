package com.memonest.app;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getBridge().setWebViewClient(new LocalRedirectWebViewClient(getBridge()));
    }

    static class LocalRedirectWebViewClient extends BridgeWebViewClient {

        private final Bridge bridgeRef;
        private String lastRequestUrl = "";

        LocalRedirectWebViewClient(Bridge bridge) {
            super(bridge);
            this.bridgeRef = bridge;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            lastRequestUrl = request.getUrl().toString();
            return super.shouldInterceptRequest(view, request);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String urlString = url.toString();
            if (
                url.getHost() != null &&
                bridgeRef.getHost().equalsIgnoreCase(url.getHost()) &&
                !urlString.equals(lastRequestUrl)
            ) {
                view.loadUrl(urlString);
                lastRequestUrl = urlString;
                return false;
            }
            return super.shouldOverrideUrlLoading(view, request);
        }
    }
}