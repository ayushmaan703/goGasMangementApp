import React, { useEffect, useRef, useState } from "react";
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Button,
} from "react-native";
import Icon from "react-native-vector-icons/FontAwesome6";
import InputField from "../../helper/InputField";
import Dropdown from "../../helper/Dropdown";
import CustomNavBar from "../../helper/CustomNavBar";
import { useDispatch, useSelector } from "react-redux";
import {
    createDailyStockEntry,
    editDailyStockEntry,
    getDailyStockEntry,
    getPaymentMethod,
} from "../../store/slice/DailyStockEntry.slice";
import DateTimePicker from "@react-native-community/datetimepicker";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import Toast from "react-native-toast-message";
import { useRoute } from "@react-navigation/native";
import { DataScanner } from "react-native-data-scanner";
import { getBalCyc } from "../../store/slice/OrderingCustomer.slice";

// QR format printed on the customer card: GO-GAS:CUSTOMER:<customerId>
const QR_PREFIX = "GO-GAS:CUSTOMER:";

const getTodayDate = () => {
    const today = new Date();
    const day = String(today.getDate()).padStart(2, "0");
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const year = today.getFullYear();

    return `${day}/${month}/${year}`;
};

const getDateObject = (dateString) => {
    if (!dateString) {
        return new Date();
    }

    // Already a Date object
    if (dateString instanceof Date) {
        return dateString;
    }

    const value = String(dateString).trim();

    // ---------------------------------------------
    // DB / API FORMAT
    // 8/28/2026 12:00:00 AM
    // ---------------------------------------------
    if (value.includes(" ")) {
        const datePart = value.split(" ")[0];

        const [month, day, year] =
            datePart.split("/").map(Number);

        return new Date(
            year,
            month - 1,
            day
        );
    }

    if (value.includes("/")) {
        const [day, month, year] =
            value.split("/").map(Number);

        return new Date(
            year,
            month - 1,
            day
        );
    }

    return new Date();
};

const formatFormDate = (dateString) => {
    const date = getDateObject(dateString);

    const day = String(
        date.getDate()
    ).padStart(2, "0");

    const month = String(
        date.getMonth() + 1
    ).padStart(2, "0");

    const year = date.getFullYear();

    return `${day}/${month}/${year}`;
};

// --------------------------------------------------
// + / - STEPPER (used for Regulator and Empty Balance)
// --------------------------------------------------
// colour coding so the field type is clear at a glance
const STEPPER_COLORS = {
    in: { main: "#059669", bg: "#ECFDF5", border: "#A7F3D0" },          // green  = stock coming in
    out: { main: "#DC2626", bg: "#FEF2F2", border: "#FECACA" },         // red    = stock going out
    regulator: { main: "#D97706", bg: "#FFFBEB", border: "#FDE68A" },   // amber  = regulator
    balEmpty: { main: "#7C3AED", bg: "#F5F3FF", border: "#DDD6FE" },    // purple = empty balance
};

const Stepper = ({ icon, label, value, onIncrement, onDecrement, color }) => {
    const accent = color || { main: "#4A90E2", bg: "#EAF3FF", border: "#BFDBFE" };

    return (
        <View>
            <Text style={[styles.inputLabel, { color: accent.main, fontWeight: "700" }]}>
                {label}
            </Text>
            <View
                style={[
                    styles.stepperContainer,
                    { backgroundColor: accent.bg, borderColor: accent.border },
                ]}
            >
                <Icon name={icon} size={15} color={accent.main} />

                <TouchableOpacity
                    style={[
                        styles.stepperBtn,
                        { backgroundColor: "#fff", borderColor: accent.border },
                    ]}
                    onPress={onDecrement}
                    activeOpacity={0.7}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                    <Icon name="minus" size={13} color={accent.main} />
                </TouchableOpacity>

                <Text style={[styles.stepperValue, { color: accent.main }]}>{value}</Text>

                <TouchableOpacity
                    style={[
                        styles.stepperBtn,
                        { backgroundColor: accent.main, borderColor: accent.main },
                    ]}
                    onPress={onIncrement}
                    activeOpacity={0.7}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                    <Icon name="plus" size={13} color="#fff" />
                </TouchableOpacity>
            </View>
        </View>
    );
};

const DailyStockEntry = ({ navigation }) => {

    const route = useRoute();
    const dispatch = useDispatch();
    const inRef = useRef(null);
    const outRef = useRef(null);
    const regulatorRef = useRef(null);
    const balEmptyRef = useRef(null);
    const amountRef = useRef(null);

    const { entry, isEdit } = route.params || {};

    const currUser = useSelector(state => state.auth.userData);
    const customerList = useSelector(state => state.customer.customerList);
    const paymentMethodList = useSelector(state => state.dailyEntry.paymentMethodList);
    const loading = useSelector(state => state.dailyPayment.loading);
    const comid = currUser?.Comid;

    const [form, setForm] = useState({
        customer: "",
        paymode: "",
        in: "0",
        out: "0",
        regulator: "0",
        balEmpty: "0",
        amount: "",
        date: getTodayDate(),
        customerId: "",
    });

    const [showDatePicker, setShowDatePicker] = useState(false);
    const [paymentDropdown, setPaymentDropdown] = useState(false);
    const [paymentType, setPaymentType] = useState("");
    const [scanning, setScanning] = useState(false);
    const [customerDropdown, setCustomerDropdown] = useState(false);
    const [customerFromQr, setCustomerFromQr] = useState(false);
    const [balCycData, setBalCycData] = useState({});

    // A customer picked by QR is read-only (Reset to change it)
    const isCustomerLocked = customerFromQr && !!form.customerId;

    console.log(form.customerId);

    const updateField = (field, value) => {

        setForm(prev => ({
            ...prev,
            [field]: value,
        }));

    };

    // + / - for numeric fields (never goes below 0)
    const adjustField = (field, delta) => {

        setForm(prev => {
            const current = Number(prev[field]) || 0;
            const next = Math.max(0, current + delta);

            return {
                ...prev,
                [field]: String(next),
            };
        });

    };

    // ----------------------------------------------
    // CUSTOMER QR SCAN
    // ----------------------------------------------
    const showScanError = (message) => {
        Toast.show({
            type: "customNotificationError",
            text1: message,
            visibilityTime: 1500,
        });
    };

    const handleScanCustomer = async () => {
        // camera is not allowed once an id is set (use Reset first)
        if (scanning || form.customerId) return;

        try {
            setScanning(true);

            // Open Google's native QR scanner
            const barcode = await DataScanner.scanBarcode({
                targetFormats: ["qr"],
                enableAutoZoom: true,
            });

            if (!barcode?.value) {
                showScanError("No QR code detected");
                return;
            }

            const qrValue = String(barcode.value).trim();

            // Accept "GO-GAS:CUSTOMER:<id>" (a bare id is also tolerated)
            const scannedId = qrValue.startsWith(QR_PREFIX)
                ? qrValue.slice(QR_PREFIX.length).trim()
                : qrValue;

            if (!scannedId) {
                showScanError("Invalid customer QR code");
                return;
            }

            // Match the scanned id against the customer list
            const matchedCustomer = (customerList || []).find(
                customer =>
                    String(customer?.CustomerId ?? "").trim().toLowerCase() ===
                    scannedId.toLowerCase()
            );

            if (!matchedCustomer) {
                showScanError("Customer not found for this QR code");
                return;
            }

            setForm(prev => ({
                ...prev,
                customerId: matchedCustomer.CustomerId,
                customer: matchedCustomer.CustomerName || "",
            }));
            setCustomerFromQr(true);

        } catch (error) {
            console.log("Customer QR scan:", error);
            showScanError(error?.message || "Unable to scan customer QR");
        } finally {
            setScanning(false);
        }
    };

    // clears the selected customer so the QR can be scanned again
    const handleResetCustomer = () => {
        setForm(prev => ({
            ...prev,
            customerId: "",
            customer: "",
        }));
        setCustomerFromQr(false);
    };

    // manual selection from the dropdown
    const handleCusotmerSelect = customer => {

        setForm(prev => ({
            ...prev,
            customerId: customer?.CustomerId || "",
            customer: customer?.CustomerName || "",
        }));
        setCustomerFromQr(false);
        setCustomerDropdown(false);
    };

    const handlePaymentSelect = payment => {

        setForm(prev => ({
            ...prev,
            paymode: payment?.Id || "",
        }));
        setPaymentType(payment?.Name || "");
        setPaymentDropdown(false);
    };

    const validateForm = () => {

        if (!form.customer.trim()) {

            Toast.show({
                type: "customNotificationError",
                text1: "Customer is required",
                visibilityTime: 1000,
            });

            return false;
        }


        if ((!form.in || Number(form.in) == 0 || Number(form.in) < 1) && (!form.regulator || !form.regulator.trim() || Number(form.regulator) == 0 || Number(form.regulator) < 1) && (!form.out || Number(form.out) == 0 || Number(form.out) < 1) && (!form.balEmpty || Number(form.balEmpty) == 0 || Number(form.balEmpty) < 1)) {

            Toast.show({
                type: "customNotificationError",
                text1: "In, Out, Regulator and Balance Empty must be greater than 0",
                visibilityTime: 1000,

            });

            return false;
        }

        // if (!form.balEmpty || Number(form.balEmpty) == 0 || Number(form.balEmpty) < 1) {

        //     Toast.show({
        //         type: "customNotificationError",
        //         text1: "Balance cannot be empty",
        //         visibilityTime: 1000,
        //     });

        //     return false;
        // }

        if (!form.paymode && Number(form.amount) > 0) {

            Toast.show({
                type: "customNotificationError",
                text1: "Please select a paymode",
                visibilityTime: 1000,
            });

            return false;
        }


        return true;
    };

    useEffect(() => {

        const fetchPaymentMethods = async () => {
            if (!comid) {
                return;
            }
            await dispatch(getPaymentMethod(comid));

        };
        fetchPaymentMethods();

    }, [comid,]);

    useEffect(() => {
        const fetch = async () => {
            if (form.customerId) {
                const res = await dispatch(getBalCyc(form.customerId));
                setBalCycData(res.payload);
            } else {
                setBalCycData(0);
            }
        };
        fetch();

    }, [form.customerId]);

    useEffect(() => {

        if (!isEdit || !entry) {
            setForm({
                customer: "",
                paymode: "",
                in: "0",
                out: "0",
                regulator: "0",
                balEmpty: "0",
                amount: "",
                date: getTodayDate(),
                customerId: "",
            })
            return;
        }


        // ----------------------------------------------
        // CUSTOMER
        // ----------------------------------------------

        const selectedCustomer =
            customerList?.find(
                customer =>
                    String(
                        customer?.CustomerName || ""
                    )
                        .trim()
                        .toLowerCase() ===
                    String(
                        entry?.Customer || ""
                    )
                        .trim()
                        .toLowerCase()
            );


        // ----------------------------------------------
        // PAYMENT MODE
        // ----------------------------------------------

        const selectedPayment = paymentMethodList?.find(payment => String(payment?.Name || "")
            .trim()
            .toLowerCase() === String(entry?.PaymentMode || "").trim().toLowerCase()
        );



        setForm({
            customer: selectedCustomer?.CustomerName || entry?.Customer || "",
            customerId: selectedCustomer?.CustomerId || "",
            paymode: selectedPayment?.Id || "",
            in: String(entry?.CycIn ?? 0),
            out: String(entry?.CycOut ?? 0),
            regulator: String(entry?.Regulator ?? 0),
            balEmpty: String(entry?.BalCyc ?? 0),
            amount: String(entry?.Amount ?? ""),
            date: entry?.OrderDate ? formatFormDate(entry.OrderDate) : getTodayDate(),
        });


        setPaymentType(
            selectedPayment?.Name ||
            entry?.PaymentMode ||
            ""
        );

    }, [
        isEdit,
        entry,
        customerList,
        paymentMethodList,
    ]);

    const handleAdd = async () => {
        if (!isEdit) {
            if (!validateForm()) {
                return;
            }
        }
        if (isEdit) {
            if (!form.paymode && Number(form.amount) > 0) {

                Toast.show({
                    type: "customNotificationError",
                    text1: "Please select a paymode",
                    visibilityTime: 1000,
                });

                return;
            }
        }

        if (!comid || !currUser?.EmpId) {
            Toast.show({
                type: "customNotificationError",
                text1: "User information is missing",
                visibilityTime: 1000,
            });
            return;
        }

        const [day, month, year] = form.date.split("/");
        const payload = {
            PayDate: `${year}-${month}-${day}`,
            OrderDate: `${year}-${month}-${day}`,
            CustomerId: form.customerId,
            CycIn: form.in || "0",
            CycOut: form.out || "0",
            BalCyc: form.balEmpty || "0",
            Regulator: form.regulator || "0",
            PayMode: form.paymode || "0",
            Amount: form.amount || "0",
            Comid: comid,
            Uid: currUser.EmpId,
            EntryId: entry?.EntryID,
        };


        //  EDIT MODE

        if (isEdit) {
            const res = await dispatch(editDailyStockEntry(payload))

            if (res.type === "editDailyStockEntry/fulfilled" && res.payload?.[0]?.EntryId) {
                Toast.show({
                    type: "customNotificationSuccess",
                    text1: "Entry updated Successfully",
                    visibilityTime: 1000,
                });
                setForm({
                    customer: "",
                    paymode: "",
                    in: "0",
                    out: "0",
                    regulator: "0",
                    balEmpty: "0",
                    amount: "",
                    date: getTodayDate(),
                    customerId: "",
                });
                navigation.navigate("EntryList")
                setPaymentType("");
                // navigation.goBack()
            } else {
                Toast.show({
                    type: "customNotificationError",
                    text1: "Something went wrong",
                    visibilityTime: 1000,
                });

            }

            return;
        }

        // CREATE
        const res = await dispatch(createDailyStockEntry(payload));
        if (res.type === "createDailyStockEntry/fulfilled" && res.payload?.[0]?.EntryId) {
            Toast.show({
                type: "customNotificationSuccess",
                text1: "Entry created successfully",
                visibilityTime: 1000,
            });
            setForm({
                customer: "",
                paymode: "",
                in: "0",
                out: "0",
                regulator: "0",
                balEmpty: "0",
                amount: "",
                date: getTodayDate(),
                customerId: "",
            });
            navigation.navigate("EntryList")
            setPaymentType("");

        } else {
            Toast.show({
                type: "customNotificationError",
                text1: "Something went wrong",
                visibilityTime: 1000,
            });

        }
    };

    return (
        <>
            <KeyboardAvoidingView
                style={styles.container}
                behavior={Platform.OS === "ios" ? "padding" : undefined}
            >
                {/* HEADER */}
                <CustomNavBar
                    navName={
                        isEdit
                            ? "Edit Daily Stock Entry"
                            : "Daily Stock Entry"
                    }
                    subtitle={
                        isEdit
                            ? "Update the pending stock entry"
                            : "Enter daily stock entry for customer"
                    }
                />
                <KeyboardAwareScrollView
                    contentContainerStyle={styles.scrollContainer}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    enableOnAndroid={true}
                >


                    <ScrollView
                        contentContainerStyle={styles.content}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                        nestedScrollEnabled={true}
                    >

                        {/* ================= CUSTOMER ================= */}
                        <View style={styles.section}>
                            {/* <View style={styles.sectionHeader}>
                                <View style={styles.sectionIcon}>
                                    <Icon
                                        name="user-group"
                                        size={14}
                                        color="#4A90E2"
                                    />
                                </View>

                                <View>
                                    <Text style={styles.sectionTitle}>
                                        Customer Details
                                    </Text>
                                    <Text style={styles.sectionSubtitle}>
                                        Select customer and payment method
                                    </Text>
                                </View>
                            </View> */}
                            {/* CUSTOMER (DROPDOWN + QR SCAN) */}
                            <View style={styles.halfField}>
                                {isCustomerLocked ? (
                                    // SCANNED VIA QR: read-only, camera blocked until Reset
                                    <>
                                        <Text style={styles.inputLabel}>
                                            Customer
                                        </Text>
                                        <View style={styles.customerLockedRow}>
                                            <View style={styles.customerLockedField}>
                                                <Icon
                                                    name="user"
                                                    size={15}
                                                    color="#777"
                                                />

                                                <View style={styles.customerLockedTextWrap}>
                                                    <Text
                                                        style={styles.customerLockedName}
                                                        numberOfLines={1}
                                                    >
                                                        {form.customer}
                                                    </Text>
                                                    <Text style={styles.customerLockedId}>
                                                        ID: {form.customerId}
                                                    </Text>
                                                </View>
                                            </View>

                                            <TouchableOpacity
                                                style={styles.resetButton}
                                                onPress={handleResetCustomer}
                                                activeOpacity={0.8}
                                            >
                                                <Icon
                                                    name="rotate-left"
                                                    size={13}
                                                    color="#DC2626"
                                                />
                                                <Text style={styles.resetButtonText}>
                                                    Reset
                                                </Text>
                                            </TouchableOpacity>
                                        </View>
                                    </>
                                ) : (
                                    // MANUAL: dropdown with the camera button beside it
                                    <View style={styles.customerPickRow}>
                                        <View style={styles.halfField}>
                                            <Dropdown
                                                icon="user"
                                                label="Customer"
                                                value={form.customer}
                                                placeholder="Select customer"
                                                open={customerDropdown}
                                                setOpen={setCustomerDropdown}
                                                data={customerList}
                                                onSelect={handleCusotmerSelect}
                                                displayKey="CustomerName"
                                            />
                                        </View>

                                        {form.customerId ? (
                                            // picked manually: camera is blocked, offer Reset instead
                                            <TouchableOpacity
                                                style={styles.sideIconButtonReset}
                                                onPress={handleResetCustomer}
                                                activeOpacity={0.8}
                                            >
                                                <Icon
                                                    name="rotate-left"
                                                    size={16}
                                                    color="#DC2626"
                                                />
                                            </TouchableOpacity>
                                        ) : (
                                            <TouchableOpacity
                                                style={[
                                                    styles.sideIconButton,
                                                    scanning && styles.disabledButton,
                                                ]}
                                                onPress={handleScanCustomer}
                                                disabled={scanning}
                                                activeOpacity={0.8}
                                            >
                                                {scanning ? (
                                                    <ActivityIndicator color="#4A90E2" />
                                                ) : (
                                                    <Icon
                                                        name="camera"
                                                        size={18}
                                                        color="#4A90E2"
                                                    />
                                                )}
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                )}
                            </View>



                            <View style={styles.row}>

                                {/* DATE */}
                                <View style={styles.halfField}>
                                    <View style={styles.dateContainer}>
                                        <Text style={styles.inputLabel}>
                                            Date
                                        </Text>

                                        <TouchableOpacity
                                            style={styles.dateField}
                                            onPress={() => setShowDatePicker(true)}
                                            activeOpacity={0.8}
                                        >
                                            <Icon
                                                name="calendar"
                                                size={15}
                                                color="#777"
                                            />

                                            <Text
                                                style={[
                                                    styles.dateValue,
                                                    !form.date && styles.placeholder,
                                                ]}
                                            >
                                                {form.date || "Select date"}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>


                            </View>


                            {/* IN + OUT */}
                            <View style={styles.row}>

                                <View style={styles.halfField}>
                                    <Stepper
                                        icon="arrow-down"
                                        label="In"
                                        value={form.in}
                                        onIncrement={() => adjustField("in", 1)}
                                        onDecrement={() => adjustField("in", -1)}
                                        color={STEPPER_COLORS.in}
                                    />

                                    {/* TYPED INPUT - kept for future use
                                    <InputField
                                        ref={inRef}
                                        icon="arrow-down"
                                        label="In"
                                        value={form.in}
                                        onChangeText={(value) =>
                                            updateField("in", value)
                                        }
                                        placeholder="Enter in quantity"
                                        keyboardType="numeric"
                                        returnKeyType="next"
                                        onSubmitEditing={() => outRef.current?.focus()}
                                    />
                                    */}
                                </View>

                                <View style={styles.halfField}>
                                    <Stepper
                                        icon="arrow-up"
                                        label="Out"
                                        value={form.out}
                                        onIncrement={() => adjustField("out", 1)}
                                        onDecrement={() => adjustField("out", -1)}
                                        color={STEPPER_COLORS.out}
                                    />

                                    {/* TYPED INPUT - kept for future use
                                    <InputField
                                        ref={outRef}
                                        icon="arrow-up"
                                        label="Out"
                                        value={form.out}
                                        onChangeText={(value) =>
                                            updateField("out", value)
                                        }
                                        placeholder="Enter out quantity"
                                        keyboardType="numeric"
                                        returnKeyType="next"
                                        onSubmitEditing={() => regulatorRef.current?.focus()}
                                    />
                                    */}
                                </View>
                            </View>

                            {/* REGULATOR + EMPTY BALANCE */}
                            <View style={styles.row}>

                                <View style={styles.halfField}>
                                    <Stepper
                                        icon="gauge"
                                        label="Regulator"
                                        value={form.regulator}
                                        onIncrement={() => adjustField("regulator", 1)}
                                        onDecrement={() => adjustField("regulator", -1)}
                                        color={STEPPER_COLORS.regulator}
                                    />

                                    {/* TYPED INPUT - kept for future use
                                    <InputField
                                        ref={regulatorRef}
                                        icon="gauge"
                                        label="Regulator"
                                        value={form.regulator}
                                        onChangeText={(value) =>
                                            updateField("regulator", value)
                                        }
                                        placeholder="Enter regulator"
                                        keyboardType="numeric"
                                        returnKeyType="next"
                                        onSubmitEditing={() => balEmptyRef.current?.focus()}
                                    />
                                    */}
                                </View>

                                <View style={styles.halfField}>
                                    <Stepper
                                        icon="box-open"
                                        label="Empty Balance"
                                        value={form.balEmpty}
                                        onIncrement={() => adjustField("balEmpty", 1)}
                                        onDecrement={() => adjustField("balEmpty", -1)}
                                        color={STEPPER_COLORS.balEmpty}
                                    />

                                    <Text style={styles.balanceHint}>
                                        Current balance: {balCycData?.BalanceCylinder || 0} cylinders
                                    </Text>

                                    {/* TYPED INPUT - kept for future use
                                    <InputField
                                        ref={balEmptyRef}
                                        icon="box-open"
                                        label="Empty Balance"
                                        value={form.balEmpty}
                                        onChangeText={(value) =>
                                            updateField("balEmpty", value)
                                        }
                                        placeholder="Enter empty balance"
                                        keyboardType="numeric"
                                        returnKeyType="next"
                                        onSubmitEditing={() => amountRef.current?.focus()}
                                    />
                                    */}
                                </View>
                            </View>

                            <View style={styles.row}>

                                {/* AMOUNT */}
                                <View style={styles.halfField}>
                                    <InputField
                                        ref={amountRef}
                                        icon="indian-rupee-sign"
                                        label="Amount"
                                        value={form.amount}
                                        onChangeText={(value) =>
                                            updateField("amount", value)
                                        }
                                        placeholder="Enter amount"
                                        keyboardType="decimal-pad"
                                        returnKeyType="done"
                                    // onSubmitEditing={() => outRef.current?.focus()}
                                    />
                                </View>
                                {/* PAYMENT */}
                                <View style={styles.halfField}>
                                    <Dropdown
                                        icon="wallet"
                                        label="Pay Mode"
                                        value={paymentType}
                                        placeholder="Select payment mode"
                                        open={paymentDropdown}
                                        setOpen={setPaymentDropdown}
                                        data={paymentMethodList}
                                        onSelect={handlePaymentSelect}
                                        displayKey="Name"
                                    />
                                </View>
                            </View>

                        </View>


                        {/* ================= TRANSACTION ================= */}
                        {/* <View style={styles.section}>
                            <View style={styles.sectionHeader}>
                                <View style={styles.sectionIcon}>
                                    <Icon
                                        name="arrow-right-arrow-left"
                                        size={14}
                                        color="#4A90E2"
                                    />
                                </View>

                                <View>
                                    <Text style={styles.sectionTitle}>
                                        Transaction Details
                                    </Text>
                                    <Text style={styles.sectionSubtitle}>
                                        Enter stock and payment information
                                    </Text>
                                </View>
                            </View>
                        </View> */}
                        {/* DATE PICKER */}
                        {showDatePicker && (
                            <DateTimePicker
                                value={getDateObject(form.date)}
                                mode="date"
                                display="default"
                                onChange={(event, selectedDate) => {
                                    setShowDatePicker(false);

                                    if (selectedDate) {
                                        const day = String(
                                            selectedDate.getDate()
                                        ).padStart(2, "0");

                                        const month = String(
                                            selectedDate.getMonth() + 1
                                        ).padStart(2, "0");

                                        const year =
                                            selectedDate.getFullYear();

                                        updateField(
                                            "date",
                                            `${day}/${month}/${year}`
                                        );
                                    }
                                }}
                            />
                        )}



                        {/* ================= SUBMIT ================= */}
                        <TouchableOpacity
                            style={[
                                styles.addButton,
                                loading && styles.disabledButton,
                            ]}
                            onPress={handleAdd}
                            disabled={loading}
                            activeOpacity={0.8}
                        >
                            {loading ? (
                                <ActivityIndicator color="#fff" />
                            ) : (
                                <>
                                    <Icon
                                        name={
                                            isEdit
                                                ? "pen-to-square"
                                                : "plus"
                                        }
                                        size={16}
                                        color="#fff"
                                    />

                                    <Text style={styles.addButtonText}>
                                        {isEdit
                                            ? "Update Transaction"
                                            : "Add Transaction"}
                                    </Text>
                                </>
                            )}
                        </TouchableOpacity>

                    </ScrollView>
                </KeyboardAwareScrollView>
            </KeyboardAvoidingView >
        </>
    );
};


export default DailyStockEntry;


// --------------------------------------------------
// STYLES
// --------------------------------------------------

const styles = StyleSheet.create({

    // =========================
    // MAIN
    // =========================

    container: {
        flex: 1,
        backgroundColor: "#F6F9FD",
        paddingBottom: 40,
    },

    scrollContainer: {
        flexGrow: 1,
        paddingBottom: 30,
    },

    content: {
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 30,
    },


    // =========================
    // SECTION CARD
    // =========================

    section: {
        backgroundColor: "#fff",
        borderRadius: 16,
        padding: 16,
        marginBottom: 16,

        elevation: 1,

        shadowColor: "#000",
        shadowOpacity: 0.04,
        shadowRadius: 5,

        shadowOffset: {
            width: 0,
            height: 2,
        },
    },

    sectionHeader: {
        flexDirection: "row",
        alignItems: "center",
        marginBottom: 18,
    },

    sectionIcon: {
        width: 30,
        height: 30,
        borderRadius: 8,

        backgroundColor: "#EAF3FF",

        alignItems: "center",
        justifyContent: "center",

        marginRight: 10,
    },

    sectionTitle: {
        color: "#252B35",
        fontSize: 16,
        fontWeight: "700",
    },

    sectionSubtitle: {
        color: "#7A8493",
        fontSize: 11,
        marginTop: 2,
    },


    // =========================
    // TWO COLUMN GRID
    // =========================

    row: {
        flexDirection: "row",
        gap: 12,
        alignItems: "flex-start",
        marginBottom: 0,
    },
    halfField: {
        flex: 1,
        minWidth: 0,
    },


    // =========================
    // DATE
    // =========================


    inputLabel: {
        fontSize: 8,
        color: "#64748B",
        marginBottom: 4,
        marginLeft: 2,
        fontFamily: "Merriweather_24pt_SemiCondensed-SemiBold",
    },

    dateField: {
        height: 58,
        gap: 10,
        minHeight: 51,
        borderRadius: 14,
        backgroundColor: "#F8FAFC",
        borderWidth: 1,
        borderColor: "#E6EBF2",
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 9,
    },

    dateValue: {
        flex: 1,
        fontSize: 15,
        color: "#222",
    },

    placeholder: {
        color: "#999",
    },


    // =========================
    // CUSTOMER QR SCAN
    // =========================

    customerPickRow: {
        flexDirection: "row",
        alignItems: "flex-end",
        gap: 10,
    },

    sideIconButton: {
        width: 58,
        height: 58,
        borderRadius: 14,
        backgroundColor: "#EAF3FF",
        borderWidth: 1,
        borderColor: "#BFDBFE",
        alignItems: "center",
        justifyContent: "center",
    },

    sideIconButtonReset: {
        width: 58,
        height: 58,
        borderRadius: 14,
        backgroundColor: "#FEF2F2",
        borderWidth: 1,
        borderColor: "#FECACA",
        alignItems: "center",
        justifyContent: "center",
    },

    scanButton: {
        height: 58,
        minHeight: 51,
        gap: 10,
        borderRadius: 14,
        backgroundColor: "#EAF3FF",
        borderWidth: 1,
        borderColor: "#BFDBFE",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 9,
    },

    scanButtonText: {
        fontSize: 15,
        fontWeight: "600",
        color: "#4A90E2",
    },

    customerLockedRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
    },

    customerLockedField: {
        flex: 1,
        minWidth: 0,
        height: 58,
        minHeight: 51,
        gap: 10,
        borderRadius: 14,
        backgroundColor: "#F1F5F9",
        borderWidth: 1,
        borderColor: "#E6EBF2",
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 9,
    },

    customerLockedTextWrap: {
        flex: 1,
        minWidth: 0,
    },

    customerLockedName: {
        fontSize: 15,
        color: "#222",
    },

    customerLockedId: {
        fontSize: 10,
        color: "#64748B",
        marginTop: 1,
    },

    resetButton: {
        height: 58,
        minHeight: 51,
        paddingHorizontal: 12,
        gap: 6,
        borderRadius: 14,
        backgroundColor: "#FEF2F2",
        borderWidth: 1,
        borderColor: "#FECACA",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
    },

    resetButtonText: {
        fontSize: 13,
        fontWeight: "600",
        color: "#DC2626",
    },


    // =========================
    // + / - STEPPER
    // =========================

    stepperContainer: {
        height: 58,
        minHeight: 51,
        gap: 8,
        borderRadius: 14,
        backgroundColor: "#F8FAFC",
        borderWidth: 1,
        borderColor: "#E6EBF2",
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 9,
    },

    stepperBtn: {
        width: 28,
        height: 28,
        borderRadius: 8,
        backgroundColor: "#EAF3FF",
        borderWidth: 1,
        borderColor: "#BFDBFE",
        alignItems: "center",
        justifyContent: "center",
    },

    stepperValue: {
        flex: 1,
        textAlign: "center",
        fontSize: 15,
        fontWeight: "600",
        color: "#222",
    },


    // =========================
    // SUBMIT BUTTON
    // =========================

    addButton: {
        height: 54,

        borderRadius: 14,

        backgroundColor: "#4A90E2",

        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",

        gap: 9,

        marginTop: 4,

        elevation: 3,

        shadowColor: "#000",
        shadowOpacity: 0.12,
        shadowRadius: 5,

        shadowOffset: {
            width: 0,
            height: 3,
        },
    },

    addButtonText: {
        color: "#fff",
        fontSize: 16,
        fontWeight: "700",
    },

    disabledButton: {
        opacity: 0.7,
    },
    balanceHint: {
        fontSize: 11,
        color: "#8A94A3",
        marginTop: 5,
        marginLeft: 2,
    },
});