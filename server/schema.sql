CREATE TABLE IF NOT EXISTS hotel(
 id integer PRIMARY KEY, name text NOT NULL, city text NOT NULL, country text NOT NULL,
 tz text NOT NULL, amenities text[] NOT NULL, photos integer[] NOT NULL,
 rating text NOT NULL, description text NOT NULL, base integer NOT NULL CHECK(base>0)
);
INSERT INTO hotel VALUES
(1,'Pearl Beach Resort','Dubai','UAE','Asia/Dubai','{Pool,Beach,Wi-Fi,Spa}','{0,12,13,4}','9.4','Wake up to sea views, enjoy breakfast on the terrace and spend a quiet afternoon by the pool, steps from the beach.',14500),
(2,'Atlas Mountain Lodge','Marrakech','Morocco','Africa/Casablanca','{Breakfast,Wi-Fi,Parking}','{9,3,5}','9.2','A quiet hideaway in the hills with sunset balconies and open-air terraces overlooking the valley.',9200),
(3,'Ubud Garden Villas','Bali','Indonesia','Asia/Makassar','{Pool,Breakfast,Spa,Wi-Fi}','{17,5,3}','9.7','Stay among palm trees and tropical gardens within easy reach of the walking trails of Ubud.',12800),
(4,'Creekside Marina Hotel','Dubai','UAE','Asia/Dubai','{Pool,Wi-Fi,Parking}','{1,11,2}','9.1','Light-filled rooms with marina views and a poolside terrace built for lazy afternoons.',11500),
(5,'Pine Lake Chalets','Interlaken','Switzerland','Europe/Zurich','{Breakfast,Wi-Fi,Parking}','{8,4,11}','9.5','A cozy lakeside chalet with easy access to forest walks and alpine trails.',17900),
(6,'Sunset Bay Suites','Bodrum','Turkey','Europe/Istanbul','{Beach,Pool,Wi-Fi,Spa}','{15,10,16,6}','9.3','Bright suites overlooking a secluded bay with a private pier and a waterfront pool.',10500),
(7,'Race Lab Hotel','Aqaba','Jordan','Asia/Amman','{Wi-Fi}','{2,11}','9.0','A single room for isolated demos',8000)
ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS room_type(
 hotel integer REFERENCES hotel, kind integer NOT NULL, label text NOT NULL,
 guests integer NOT NULL CHECK(guests>0), PRIMARY KEY(hotel,kind)
);
INSERT INTO room_type SELECT id,1,'Deluxe Room',2 FROM hotel ON CONFLICT DO NOTHING;
INSERT INTO room_type SELECT id,2,'Family Suite',4 FROM hotel WHERE id<>7 ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS inventory_day(
 hotel integer,kind integer,night date,capacity integer NOT NULL CHECK(capacity BETWEEN 0 AND 500),
 closed boolean NOT NULL DEFAULT false,no_departure boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 1,PRIMARY KEY(hotel,kind,night),
 FOREIGN KEY(hotel,kind) REFERENCES room_type
);
INSERT INTO inventory_day(hotel,kind,night,capacity)
 SELECT hotel,kind,current_date+i,CASE WHEN hotel=7 OR kind=2 THEN 1 ELSE 3 END
 FROM room_type CROSS JOIN generate_series(-1,400) i ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS rate_day(
 hotel integer,kind integer,night date,plan text CHECK(plan IN ('flex','saver')),
 price integer NOT NULL CHECK(price>0),closed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(hotel,kind,night,plan),FOREIGN KEY(hotel,kind,night) REFERENCES inventory_day
);
INSERT INTO rate_day(hotel,kind,night,plan,price)
 SELECT hotel,kind,night,p,base+5000*(kind-1)+CASE WHEN p='flex' THEN 2000 ELSE 0 END
 +CASE WHEN extract(isodow FROM night) IN (5,6) THEN 1200 ELSE 0 END
 FROM inventory_day i JOIN hotel h ON i.hotel=h.id CROSS JOIN unnest(ARRAY['flex','saver']) p
 ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS quote(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner text NOT NULL, offer jsonb NOT NULL,
 expiry timestamptz NOT NULL DEFAULT clock_timestamp()+interval '10 minutes'
);
CREATE TABLE IF NOT EXISTS reservation(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner text NOT NULL,scope text NOT NULL,
 hotel integer,kind integer,arrival date NOT NULL,departure date NOT NULL CHECK(departure>arrival),
 state text NOT NULL CHECK(state IN ('HELD','CONFIRMED','CANCELLED','EXPIRED')),
 offer jsonb NOT NULL, expiry timestamptz NOT NULL, created timestamptz NOT NULL DEFAULT clock_timestamp(),
 ref text UNIQUE, FOREIGN KEY(hotel,kind) REFERENCES room_type
);
CREATE INDEX IF NOT EXISTS occupancy ON reservation(scope,hotel,kind,arrival,departure);
CREATE INDEX IF NOT EXISTS owned ON reservation(owner,created);
CREATE TABLE IF NOT EXISTS reservation_night(
 booking uuid REFERENCES reservation, night date, price integer NOT NULL CHECK(price>0),
 PRIMARY KEY(booking,night)
);
CREATE TABLE IF NOT EXISTS request_result(
 owner text, op text, key text, input jsonb NOT NULL, result jsonb,
 PRIMARY KEY(owner,op,key)
);
CREATE TABLE IF NOT EXISTS booking_event(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, scope text NOT NULL, actor text NOT NULL,
 action text NOT NULL, detail jsonb NOT NULL, occurred timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS staff_session(actor text PRIMARY KEY,expires timestamptz NOT NULL);
