# Razorpay test mode setup

The application accepts test-mode Razorpay credentials only. Add these values to the **backend** environment (local `backend/.env` and the backend hosting service's environment settings):

```env
RAZORPAY_API_KEY_TEST_ONLY_MODE=rzp_test_...
RAZORPAY_API_SECRET_TEST_ONLY_MODE=...
RAZORPAY_WEBHOOK_SECRET_TEST_ONLY_MODE=...
```

Never put the API secret or webhook secret in frontend environment variables or commit real values. The API key ID must begin with `rzp_test_`; the backend rejects other key IDs.

After deploying the backend, configure the Razorpay test-mode webhook URL:

```text
https://hotel-feedback-management-system.onrender.com/api/payments/webhook
```

Subscribe to these events:

- `payment.authorized`
- `payment.failed`
- `order.paid`
- `refund.processed`

Use the same webhook secret in the Razorpay dashboard and `RAZORPAY_WEBHOOK_SECRET_TEST_ONLY_MODE`. Razorpay must be able to reach the deployed HTTPS URL. The endpoint verifies the signature against the unmodified request body, checks payment/order details with Razorpay, and deduplicates events by Razorpay's event ID.

Staff payment QR requests expire after five minutes. The first QR contains a web URL for `/pay/:requestId`; it is not a UPI merchant QR. Use a phone camera to open the web page, not PhonePe's Scan & Pay screen. A locally generated `localhost` URL only works on the computer running the frontend; phone scans need the deployed HTTPS frontend. Razorpay test mode simulates UPI inside Checkout and does not support real UPI app switching or live UPI QR payments. If Checkout displays a simulated QR, an actual UPI app such as PhonePe cannot complete that test payment. Use Razorpay's test UPI IDs `success@razorpay` and `failure@razorpay` to simulate success and failure. The browser's Checkout result is not trusted on its own: the backend verifies the signature and fetches the payment/order before assigning a customer number. The webhook remains the recovery path for delayed confirmations.

The customer number counter is independent for each hotel and uses the Asia/Kolkata calendar day. The customer may continue to feedback or skip it after a confirmed payment. Public hotel reviews can be submitted without payment.

Before relying on live transactions, replace the test-only integration with a separately reviewed live-mode configuration and credentials. This project intentionally has no live-mode path.
