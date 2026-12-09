package com.bajahaw.aichat;

import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputConnectionWrapper;
import android.view.inputmethod.InputContentInfo;
import android.webkit.WebView;

/**
 * A WebView that advertises image/video support to the IME. Without this the
 * system keyboard disables its clipboard/paste image tiles, because a plain
 * WebView textarea reports text-only MIME types.
 */
public class RichWebView extends WebView {

    public interface OnImageCommitListener {
        /**
         * Called when the IME commits an image. The listener owns the
         * permission and must release it when done reading.
         */
        void onImageCommit(InputContentInfo info, boolean permissionGranted);
    }

    private OnImageCommitListener listener;

    public RichWebView(Context context) {
        super(context);
    }

    public void setOnImageCommitListener(OnImageCommitListener listener) {
        this.listener = listener;
    }

    @Override
    public InputConnection onCreateInputConnection(EditorInfo outAttrs) {
        InputConnection ic = super.onCreateInputConnection(outAttrs);
        if (ic == null) return null;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            outAttrs.contentMimeTypes = new String[]{"image/*", "video/*"};
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) {
            return ic;
        }

        return new InputConnectionWrapper(ic, false) {
            @Override
            public boolean commitContent(InputContentInfo info, int flags, Bundle opts) {
                if (info != null && listener != null) {
                    boolean granted = false;
                    try {
                        if ((flags & InputConnection.INPUT_CONTENT_GRANT_READ_URI_PERMISSION) != 0) {
                            info.requestPermission();
                            granted = true;
                        }
                        listener.onImageCommit(info, granted);
                        return true;
                    } catch (Exception e) {
                        if (granted) {
                            try {
                                info.releasePermission();
                            } catch (Exception ignored) {
                            }
                        }
                    }
                }
                return super.commitContent(info, flags, opts);
            }
        };
    }
}
