"""Log Android battery telemetry over an existing ADB connection, without changing device state."""
import argparse
import json
import subprocess
import time


def sample(text, seconds):
    fields = {k.strip().lower(): v.strip().lower() for k, sep, v in
              (s.partition(':') for s in text.splitlines()) if sep}
    def number(key):
        try:
            return int(fields[key])
        except (ValueError, KeyError):
            return None
    temp = number('temperature')
    return dict(seconds=round(seconds, 3), charge_uAh=number('charge counter'),
                voltage_mV=number('voltage'), battery_C=None if temp is None else temp/10,
                level=number('level'), discharging=number('status') == 3 and
                all(fields.get(k+' powered') == 'false' for k in ('ac', 'usb', 'wireless')) and
                fields.get('dock powered','false') == 'false' and 'updates stopped' not in text.lower())


def estimate(rows):
    if len(rows)<2 or any(not r['discharging'] or not (r['charge_uAh'] or 0)>0 or
                          not 2000 <= (r['voltage_mV'] or 0) <= 10000 for r in rows):
        return None
    energy=0
    for a,b in zip(rows,rows[1:]):
        if b['seconds']<=a['seconds'] or b['charge_uAh']>a['charge_uAh']:
            return None
        energy+=(a['charge_uAh']-b['charge_uAh'])*(a['voltage_mV']+b['voltage_mV'])/2e9
    duration=rows[-1]['seconds']-rows[0]['seconds']
    if duration<60 or not energy:
        return None
    return dict(wholeDeviceWh=round(energy,5),meanDeviceW=round(energy*3600/duration,3))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',help='New local JSON file')
    parser.add_argument('--serial',help='ADB device when multiple devices are connected')
    parser.add_argument('--seconds',type=int,default=900)
    args=parser.parse_args()
    if not 60<=args.seconds<=43200:
        parser.error('Use 60 to 43200 seconds')
    command=['adb']+(['-s',args.serial] if args.serial else [])+['shell','dumpsys','battery']
    rows=[]
    with open(args.output,'x',encoding='utf-8') as out:
        start=time.monotonic()
        complete=False
        try:
            while True:
                data=subprocess.check_output(command,text=True,timeout=10)
                elapsed=time.monotonic()-start
                rows.append(sample(data,elapsed))
                print(rows[-1],flush=True)
                if elapsed-rows[0]["seconds"]>=args.seconds:
                    complete=True
                    break
                time.sleep(min(10,args.seconds+rows[0]["seconds"]-elapsed))
        finally:
            json.dump(dict(complete=complete,estimate=estimate(rows) if complete else None,
                           samples=rows),out,indent=2)
