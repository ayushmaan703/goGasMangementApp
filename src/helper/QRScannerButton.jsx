import React, { useState } from "react";
import {
    ActivityIndicator,
    StyleSheet,
    TouchableOpacity,
} from "react-native";
import Icon from "react-native-vector-icons/FontAwesome6";
import { DataScanner } from "react-native-data-scanner";

/**
 * Reusable native QR/barcode scanner button.
 *
 * Props:
 * - onScan(value, barcode): called with the scanned text and original result.
 * - onError(error): called when scanning fails (optional).
 * - disabled: prevents scanning (optional).
 * - targetFormats: DataScanner formats (defaults to QR only).
 * - enableAutoZoom: enables native auto zoom (defaults to true).
 * - buttonStyle: overrides the default button style (optional).
 * - iconColor: camera/loading indicator color (defaults to #4A90E2).
 * - iconSize: camera icon size (defaults to 18).
 * - renderButton: optional function receiving { scanning, scan } to render a
 *   completely custom trigger. If omitted, the default camera button is used.
 */
const QRScannerButton = ({
    onScan,
    onError,
    disabled = false,
    targetFormats = ["qr"],
    enableAutoZoom = true,
    buttonStyle,
    iconColor = "#4A90E2",
    iconSize = 18,
    renderButton,
}) => {
    const [scanning, setScanning] = useState(false);

    const scan = async () => {
        if (scanning || disabled) return;

        setScanning(true);
        try {
            const barcode = await DataScanner.scanBarcode({
                targetFormats,
                enableAutoZoom,
            });

            const value = barcode?.value;
            if (value === undefined || value === null || !String(value).trim()) {
                onError?.(new Error("No QR code detected"));
                return;
            }

            onScan?.(String(value).trim(), barcode);
        } catch (error) {
            // A user cancelling the native scanner may also reach this catch;
            // the parent can decide whether/how to display the error.
            onError?.(error);
        } finally {
            setScanning(false);
        }
    };

    if (renderButton) {
        return renderButton({ scanning, scan, disabled: disabled || scanning });
    }

    return (
        <TouchableOpacity
            style={[
                styles.button,
                buttonStyle,
                (disabled || scanning) && styles.disabled,
            ]}
            onPress={scan}
            disabled={disabled || scanning}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Scan QR code"
        >
            {scanning ? (
                <ActivityIndicator color={iconColor} />
            ) : (
                <Icon name="camera" size={iconSize} color={iconColor} />
            )}
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    button: {
        width: 58,
        height: 58,
        borderRadius: 14,
        backgroundColor: "#EAF3FF",
        borderWidth: 1,
        borderColor: "#BFDBFE",
        alignItems: "center",
        justifyContent: "center",
    },
    disabled: {
        opacity: 0.7,
    },
});

export default QRScannerButton;
