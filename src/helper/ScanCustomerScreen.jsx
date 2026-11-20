
import React, { useState } from 'react';

import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ActivityIndicator,
    StatusBar,
    Alert,
} from 'react-native';

import { DataScanner } from 'react-native-data-scanner';

import axiosInstance from '../../src/helper/AxiosInstance.js';

const QR_PREFIX = 'GO-GAS:CUSTOMER:';

export default function ScanCustomerScreen({ navigation }) {

    const [loading, setLoading] = useState(false);

    const scanCustomer = async () => {
        if (loading) return;

        try {
            setLoading(true);

            // Open Google's native QR scanner
            const barcode = await DataScanner.scanBarcode({
                targetFormats: ['qr'],
                enableAutoZoom: true,
            });

            if (!barcode?.value) {
                throw new Error('No QR code detected');
            }

            const qrValue = barcode.value;


            // Validate QR prefix
            if (!qrValue.startsWith(QR_PREFIX)) {
                throw new Error('Invalid Go Gas customer QR code');
            }

            // Extract customer ID
            const customerId = qrValue.slice(QR_PREFIX.length);

            if (!/^[a-fA-F0-9]{24}$/.test(customerId)) {
                throw new Error('Invalid customer ID');
            }

            // Fetch customer details
            const response = await axiosInstance.get(
                `/customers/${customerId}`
            );

            const customer = response.data.customer;

            if (!customer) {
                throw new Error('Customer not found');
            }

            // Navigate to customer details
            navigation.navigate('CustomerDetails', {
                customerId: customer._id,
                customer,
            });

        } catch (error) {

            console.log('Customer QR scan:', error);

            Alert.alert(
                'Scan Failed',
                error.response?.data?.message ||
                error.message ||
                'Unable to scan customer QR'
            );

        } finally {
            setLoading(false);
        }
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="dark-content" />

            <View style={styles.content}>

                <Text style={styles.icon}>▦</Text>

                <Text style={styles.title}>
                    Scan Customer QR
                </Text>

                <Text style={styles.subtitle}>
                    Scan the QR code printed on the customer's
                    Go Gas identification card to retrieve their details.
                </Text>

                <TouchableOpacity
                    style={[
                        styles.scanButton,
                        loading && styles.disabledButton,
                    ]}
                    onPress={scanCustomer}
                    disabled={loading}
                >
                    {loading ? (
                        <ActivityIndicator color="#FFFFFF" />
                    ) : (
                        <Text style={styles.scanButtonText}>
                            Scan QR Code
                        </Text>
                    )}
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.cancelButton}
                    onPress={() => navigation.goBack()}
                >
                    <Text style={styles.cancelText}>
                        Cancel
                    </Text>
                </TouchableOpacity>

            </View>
        </View>
    );
}

const styles = StyleSheet.create({

    container: {
        flex: 1,
        backgroundColor: '#F8F7FC',
        justifyContent: 'center',
        padding: 24,
    },

    content: {
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        padding: 30,
        borderRadius: 20,
        elevation: 3,
    },

    icon: {
        fontSize: 65,
        color: '#8B5CF6',
        marginBottom: 20,
    },

    title: {
        fontSize: 23,
        fontWeight: '700',
        color: '#1F2937',
    },

    subtitle: {
        fontSize: 14,
        color: '#6B7280',
        textAlign: 'center',
        lineHeight: 22,
        marginTop: 12,
        marginBottom: 30,
    },

    scanButton: {
        backgroundColor: '#8B5CF6',
        width: '100%',
        padding: 16,
        borderRadius: 12,
        alignItems: 'center',
    },

    disabledButton: {
        opacity: 0.6,
    },

    scanButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
    },

    cancelButton: {
        marginTop: 20,
        padding: 12,
    },

    cancelText: {
        color: '#6B7280',
        fontSize: 15,
        fontWeight: '600',
    },

});
