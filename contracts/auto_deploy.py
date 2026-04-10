import os
import json
import base64
import time
from algosdk import account, mnemonic
from algosdk.v2client import algod
from algosdk.transaction import ApplicationCreateTxn, StateSchema, OnComplete

ALGOD_ADDRESS = "https://testnet-api.algonode.cloud"
ALGOD_TOKEN = ""
algod_client = algod.AlgodClient(ALGOD_TOKEN, ALGOD_ADDRESS)

def compile_program(client, source_code):
    resp = client.compile(source_code.decode('utf-8'))
    return base64.b64decode(resp['result'])


def load_deployer_credentials():
    private_key = os.environ.get("DEPLOY_PRIVATE_KEY")
    deploy_mnemonic = os.environ.get("DEPLOY_MNEMONIC")

    if not private_key and deploy_mnemonic:
        private_key = mnemonic.to_private_key(deploy_mnemonic)

    if not private_key:
        raise RuntimeError(
            "Missing deployer credentials. Set DEPLOY_PRIVATE_KEY or DEPLOY_MNEMONIC environment variable."
        )

    return private_key, account.address_from_private_key(private_key)

def deploy():
    private_key, address = load_deployer_credentials()
        
    print(f"Waiting for funds on: {address}")
    
    while True:
        try:
            info = algod_client.account_info(address)
            balance = info.get("amount", 0)
            if balance >= 2000000:
                print(f"✅ Funds detected! Balance: {balance / 1000000} ALGO")
                break
        except Exception:
            pass
        time.sleep(3)

    print("⏳ Compiling...")
    with open("build/approval.teal", "rb") as f:
        app_prog = compile_program(algod_client, f.read())
    with open("build/clear.teal", "rb") as f:
        clear_prog = compile_program(algod_client, f.read())
        
    with open("build/contract_info.json", "r") as f:
        info = json.load(f)

    print("⏳ Building deployment transaction...")
    params = algod_client.suggested_params()
    
    txn = ApplicationCreateTxn(
        sender=address,
        sp=params,
        on_complete=OnComplete.NoOpOC,
        approval_program=app_prog,
        clear_program=clear_prog,
        global_schema=StateSchema(info["global_schema"]["num_uints"], info["global_schema"]["num_bytes"]),
        local_schema=StateSchema(info["local_schema"]["num_uints"], info["local_schema"]["num_bytes"]),
    )
    
    signed_txn = txn.sign(private_key)
    txid = algod_client.send_transaction(signed_txn)
    
    print("⏳ Waiting for confirmation...")
    for _ in range(15):
        try:
            ptinfo = algod_client.pending_transaction_info(txid)
            if ptinfo.get("confirmed-round", 0) > 0:
                app_id = ptinfo["application-index"]
                print(f"🎉 DEPLOYMENT SUCCESSFUL! 🎉")
                print(f"App ID: {app_id}")
                
                js_path = "../src/lib/algod.js"
                with open(js_path, "r") as ff:
                    content = ff.read()
                
                import re
                content = re.sub(r'APP_ID:\s*\d+', f'APP_ID: {app_id}', content)
                with open(js_path, "w") as ff:
                    ff.write(content)
                    
                print(f"✅ Automatically updated src/lib/algod.js with the new App ID!")
                return
        except Exception:
            pass
        time.sleep(2)
        
    print("❌ Timed out waiting.")

if __name__ == "__main__":
    deploy()
