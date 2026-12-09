#!/usr/bin/env python3
"""
Hash the idpSub column in a CSV file using blake2b.
Usage: hash_idp_sub.py <input_csv> <output_csv>
Requires SALT environment variable.
"""
import csv
import hashlib
import os
import sys


def main():
    if len(sys.argv) != 3:
        print("Usage: hash_idp_sub.py <input_csv> <output_csv>", file=sys.stderr)
        sys.exit(1)

    input_csv = sys.argv[1]
    output_csv = sys.argv[2]

    salt = os.environ.get('SALT', '').encode()
    if not salt:
        print("ERROR: Missing SALT environment variable", file=sys.stderr)
        sys.exit(1)

    with open(input_csv, 'r') as f_in, open(output_csv, 'w', newline='') as f_out:
        reader = csv.DictReader(f_in)
        
        # Check if file has headers
        if reader.fieldnames is None:
            print("ERROR: Input CSV is empty or has no headers", file=sys.stderr)
            sys.exit(1)
        
        writer = csv.DictWriter(f_out, fieldnames=reader.fieldnames)
        writer.writeheader()
        
        for row in reader:
            for field in ['idpSub', 'id']:
                if row.get(field):
                    h = hashlib.blake2b(key=salt, digest_size=16)
                    h.update(row[field].encode())
                    row[field] = h.hexdigest()
            writer.writerow(row)


if __name__ == '__main__':
    main()
