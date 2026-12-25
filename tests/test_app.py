import json
import secrets
import unittest

from app import app
from storage import connect


class HamburburBoxTests(unittest.TestCase):
    def setUp(self):
        app.config.update(TESTING=True, SECRET_KEY="test-secret-key")
        self.client = app.test_client()
        self.username = "test_" + secrets.token_hex(4)
        response = self.client.post("/api/register", json={"username": self.username, "password": "testing-password-123"})
        self.assertEqual(response.status_code, 201)
        self.created_ids = []

    def tearDown(self):
        with connect() as con:
            con.execute("DELETE FROM users WHERE username=?", (self.username,))

    def test_health(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["ok"])

    def test_create_public_build_and_remix(self):
        document = {"rootItem": {"itemID": "item_crate", "children": [{"itemID": "item_banana"}]}}
        response = self.client.post("/api/inventions", json={
            "title": "Test invention",
            "description": "A test build",
            "tags": ["test", "tool"],
            "visibility": "public",
            "document": document,
        })
        self.assertEqual(response.status_code, 201, response.get_json())
        invention = response.get_json()["invention"]
        self.created_ids.append(invention["id"])
        public = self.client.get("/api/inventions?q=Test")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(len(public.get_json()["inventions"]), 1)
        remix = self.client.post(f"/api/inventions/{invention['id']}/remix", json={})
        self.assertEqual(remix.status_code, 201, remix.get_json())
        self.assertEqual(remix.get_json()["invention"]["document"], document)

    def test_courier_pin_attempts_are_rate_limited(self):
        created = self.client.post("/api/inventions", json={
            "title": "Courier source",
            "visibility": "private",
            "document": {"itemID": "item_crate"},
        })
        self.assertEqual(created.status_code, 201)
        invention_id = created.get_json()["invention"]["id"]
        order_response = self.client.post("/api/courier/orders", json={
            "inventionId": invention_id,
            "recipient": "Test Recipient",
        })
        self.assertEqual(order_response.status_code, 201)
        order_data = order_response.get_json()
        order_id = order_data["order"]["id"]
        wrong_pin = "1111" if order_data["pin"] != "1111" else "2222"
        for _ in range(4):
            wrong = self.client.post("/api/courier/claim", json={
                "orderId": order_id,
                "pin": wrong_pin,
                "gameName": "Test Recipient",
            })
            self.assertEqual(wrong.status_code, 403)
        locked = self.client.post("/api/courier/claim", json={
            "orderId": order_id,
            "pin": wrong_pin,
            "gameName": "Test Recipient",
        })
        self.assertEqual(locked.status_code, 429)

    def test_courier_delivery_upload_is_queued(self):
        import io
        response = self.client.post(
            "/api/courier/deliveries",
            data={
                "invention": (io.BytesIO(b'{"rootItem":{"itemID":"item_crate"}}'), "crate.json"),
                "recipient": "Test Recipient",
                "roomCode": "PRIVATE42",
                "returnRoom": "BURGERBOT",
                "confirmed": "1",
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 202, response.get_json())
        delivery = response.get_json()["delivery"]
        self.assertEqual(delivery["recipient"], "Test Recipient")
        self.assertEqual(delivery["targetRoom"], "PRIVATE42")
        self.assertEqual(delivery["returnRoom"], "BURGERBOT")
        self.assertEqual(delivery["status"], "queued")
        listed = self.client.get("/api/courier/deliveries")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(len(listed.get_json()["deliveries"]), 1)

    def test_courier_delivery_rejects_invalid_json_and_missing_consent(self):
        import io
        invalid = self.client.post(
            "/api/courier/deliveries",
            data={
                "invention": (io.BytesIO(b'{"notAnInvention":true}'), "bad.json"),
                "recipient": "Test Recipient",
                "roomCode": "ROOM1",
                "confirmed": "1",
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(invalid.status_code, 400)
        no_consent = self.client.post(
            "/api/courier/deliveries",
            data={
                "invention": (io.BytesIO(b'{"itemID":"item_crate"}'), "crate.json"),
                "recipient": "Test Recipient",
                "roomCode": "ROOM1",
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(no_consent.status_code, 400)

    def test_invalid_game_json_is_rejected(self):
        response = self.client.post("/api/inventions", json={"title": "Bad", "document": {"hello": "world"}})
        self.assertEqual(response.status_code, 400)
        self.assertIn("root", response.get_json()["error"].lower())

    def test_private_build_not_publicly_listed(self):
        response = self.client.post("/api/inventions", json={
            "title": "Private test",
            "visibility": "private",
            "document": {"itemID": "item_crate"},
        })
        self.assertEqual(response.status_code, 201, response.get_json())
        invention_id = response.get_json()["invention"]["id"]
        public = self.client.get("/api/inventions")
        self.assertFalse(any(x["id"] == invention_id for x in public.get_json()["inventions"]))


if __name__ == "__main__":
    unittest.main(verbosity=2)
